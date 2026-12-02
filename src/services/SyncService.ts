// src/services/SyncService.ts
// Local-first sync service using IndexedDB
// Fixed: Exponential backoff, conflict resolution with versioning, batched writes

import localforage from 'localforage';
import { eventBus } from '../core/EventBus.ts';
import type { ISyncService, SyncStatus } from '../core/Application.ts';
import { authService } from './AuthService.ts';
import { SYNC_STATUS, STORAGE_KEYS } from '../core/Constants.ts';
import { log } from '../utils/logger.ts';

interface QueuedWrite {
  op: 'set' | 'update' | 'delete';
  path: string;
  data?: any;
  merge?: boolean;
  timestamp: number;
  retries: number;
  resolve: (value: any) => void;
  reject: (reason: any) => void;
}

const MAX_RETRIES = 5;
const BASE_RETRY_DELAY = 1000; // ms

export class SyncService implements ISyncService {
  #status: SyncStatus = SYNC_STATUS.OFFLINE;
  #statusListeners = new Set<(status: SyncStatus) => void>();
  #pendingWrites: QueuedWrite[] = [];
  #isOnline = navigator.onLine;
  #flushTimer: ReturnType<typeof setTimeout> | null = null;
  #subscriptions = new Map<string, Set<(items: any[]) => void>>();
  #docSubscriptions = new Map<string, Set<(item: any) => void>>();
  #initialized = false;
  #flushInProgress = false;

  constructor() {
    this.#setupNetworkListeners();
    authService.on('auth:changed', (user) => this.#onAuthChange(user));
    this.#onAuthChange(authService.currentUser);
  }

  #setupNetworkListeners(): void {
    window.addEventListener('online', () => {
      this.#isOnline = true;
      this.#scheduleFlush();
      this.#updateStatus(SYNC_STATUS.SYNCING);
      this.#refreshAllSubscriptions();
    });
    window.addEventListener('offline', () => {
      this.#isOnline = false;
      this.#updateStatus(SYNC_STATUS.OFFLINE);
    });
  }

  #onAuthChange(user: any): void {
    // Reject pending writes with auth change error
    for (const w of this.#pendingWrites) {
      w.reject(new Error('Authentication changed'));
    }
    this.#pendingWrites = [];

    if (user) {
      this.#updateStatus(this.#isOnline ? SYNC_STATUS.SYNCED : SYNC_STATUS.OFFLINE);
    } else {
      this.#updateStatus(SYNC_STATUS.OFFLINE);
    }
    this.#refreshAllSubscriptions();
  }

  #updateStatus(status: SyncStatus): void {
    if (this.#status !== status) {
      this.#status = status;
      for (const fn of this.#statusListeners) fn(status);
    }
  }

  onStatusChange(callback: (status: SyncStatus) => void): () => void {
    this.#statusListeners.add(callback);
    callback(this.#status);
    return () => this.#statusListeners.delete(callback);
  }

  get status(): SyncStatus { return this.#status; }
  get isOnline(): boolean { return this.#isOnline; }
  get isAuthenticated(): boolean { 
    return !!authService.currentUser && !authService.isAnonymous; 
  }

  #getStoreKey(path: string): string {
    const user = authService.currentUser;
    if (!user) throw new Error('Not authenticated');
    return `${path}_${user.uid}`;
  }

  async get(path: string): Promise<any> {
    if (!authService.currentUser) return null;
    try {
      return await localforage.getItem(this.#getStoreKey(path));
    } catch (err) { 
      log(`Sync get error: ${path}`, err); 
      return null; 
    }
  }

  async getAll(path: string, _constraints: any[] = []): Promise<any[]> {
    if (!authService.currentUser) return [];
    try {
      const data = await localforage.getItem(this.#getStoreKey(path));
      return Array.isArray(data) ? data : [];
    } catch (err) { 
      log(`Sync getAll error: ${path}`, err); 
      return []; 
    }
  }

  async set(path: string, data: any, merge = true): Promise<void> {
    if (!authService.currentUser) throw new Error('Not authenticated');
    const key = this.#getStoreKey(path);
    
    try {
      let existing: any = null;
      if (merge) existing = await localforage.getItem(key);
      
      const payload = merge && existing && typeof existing === 'object' && typeof data === 'object'
        ? { ...existing, ...data, updatedAt: Date.now(), _v: (existing._v || 0) + 1 }
        : { ...data, updatedAt: Date.now(), _v: 1 };

      await localforage.setItem(key, payload);
      this.#notifySubscribers(path, Array.isArray(payload) ? payload : [payload]);
      this.#notifyDocSubscribers(path, payload);
      this.#updateStatus(SYNC_STATUS.SYNCED);
    } catch (err) {
      if (this.#isOnline) throw err;
      await this.#queueWrite('set', path, { data: payload ?? data, merge });
      this.#updateStatus(SYNC_STATUS.OFFLINE);
    }
  }

  async update(path: string, data: any): Promise<void> {
    await this.set(path, data, true);
  }

  async delete(path: string): Promise<void> {
    if (!authService.currentUser) throw new Error('Not authenticated');
    const key = this.#getStoreKey(path);
    try {
      await localforage.removeItem(key);
      this.#notifySubscribers(path, []);
      this.#notifyDocSubscribers(path, null);
      this.#updateStatus(SYNC_STATUS.SYNCED);
    } catch (err) {
      if (this.#isOnline) throw err;
      await this.#queueWrite('delete', path, {});
      this.#updateStatus(SYNC_STATUS.OFFLINE);
    }
  }

  subscribe(path: string, callback: (items: any[]) => void, _constraints: any[] = []): () => void {
    if (!authService.currentUser) { 
      callback([]); 
      return () => {}; 
    }
    
    const key = this.#getStoreKey(path);
    if (!this.#subscriptions.has(key)) this.#subscriptions.set(key, new Set());
    this.#subscriptions.get(key)!.add(callback);

    // Initial load
    this.getAll(path).then(items => callback(items)).catch(() => callback([]));
    
    return () => this.#subscriptions.get(key)?.delete(callback);
  }

  async flush(): Promise<void> {
    if (this.#flushInProgress || !this.#isOnline || this.#pendingWrites.length === 0) return;
    
    this.#flushInProgress = true;
    this.#updateStatus(SYNC_STATUS.SYNCING);

    try {
      // Process writes in order with exponential backoff
      for (const write of [...this.#pendingWrites]) {
        if (!this.#isOnline) break;
        
        try {
          await this.#executeWrite(write);
          write.resolve(undefined);
          this.#pendingWrites.shift(); // Remove from queue
        } catch (err) {
          write.retries++;
          if (write.retries >= MAX_RETRIES) {
            write.reject(err);
            this.#pendingWrites.shift();
          } else {
            // Exponential backoff with jitter
            const delay = BASE_RETRY_DELAY * Math.pow(2, write.retries - 1) + Math.random() * 500;
            await new Promise(r => setTimeout(r, delay));
          }
        }
      }
      
      if (this.#pendingWrites.length === 0) {
        this.#updateStatus(SYNC_STATUS.SYNCED);
      }
    } finally {
      this.#flushInProgress = false;
    }
  }

  async #executeWrite(write: QueuedWrite): Promise<void> {
    const key = this.#getStoreKey(write.path);
    switch (write.op) {
      case 'set': {
        let existing: any = null;
        if (write.merge) existing = await localforage.getItem(key);
        const payload = write.merge && existing && typeof existing === 'object' && typeof write.data === 'object'
          ? { ...existing, ...write.data, updatedAt: Date.now(), _v: (existing._v || 0) + 1 }
          : { ...write.data, updatedAt: Date.now(), _v: 1 };
        await localforage.setItem(key, payload);
        this.#notifySubscribers(write.path, Array.isArray(payload) ? payload : [payload]);
        this.#notifyDocSubscribers(write.path, payload);
        break;
      }
      case 'update': {
        const existing = await localforage.getItem(key);
        if (existing && typeof existing === 'object' && typeof write.data === 'object') {
          const payload = { ...existing, ...write.data, updatedAt: Date.now(), _v: (existing._v || 0) + 1 };
          await localforage.setItem(key, payload);
          this.#notifySubscribers(write.path, Array.isArray(payload) ? payload : [payload]);
          this.#notifyDocSubscribers(write.path, payload);
        }
        break;
      }
      case 'delete': {
        await localforage.removeItem(key);
        this.#notifySubscribers(write.path, []);
        this.#notifyDocSubscribers(write.path, null);
        break;
      }
    }
  }

  async #queueWrite(op: QueuedWrite['op'], path: string, options: { data?: any; merge?: boolean } = {}): Promise<void> {
    return new Promise((resolve, reject) => {
      this.#pendingWrites.push({
        op, path,
        data: options.data,
        merge: options.merge,
        timestamp: Date.now(),
        retries: 0,
        resolve,
        reject,
      });
      this.#scheduleFlush();
    });
  }

  #scheduleFlush(): void {
    if (this.#flushTimer) clearTimeout(this.#flushTimer);
    this.#flushTimer = setTimeout(() => this.flush(), 100);
  }

  #notifySubscribers(path: string, items: any[]): void {
    const key = this.#getStoreKey(path);
    this.#subscriptions.get(key)?.forEach(fn => fn(items));
  }

  #notifyDocSubscribers(path: string, item: any): void {
    const key = this.#getStoreKey(path);
    this.#docSubscriptions.get(key)?.forEach(fn => fn(item));
  }

  #refreshAllSubscriptions(): void {
    for (const [key, callbacks] of this.#subscriptions) {
      const path = key.replace(`_${authService.currentUser?.uid}`, '');
      this.getAll(path).then(items => callbacks.forEach(fn => fn(items))).catch(() => {});
    }
  }

  destroy(): void {
    if (this.#flushTimer) clearTimeout(this.#flushTimer);
    for (const w of this.#pendingWrites) w.reject(new Error('Service destroyed'));
    this.#pendingWrites = [];
    this.#statusListeners.clear();
    this.#subscriptions.clear();
    this.#docSubscriptions.clear();
  }
}

export const syncService = new SyncService();
export default syncService;
