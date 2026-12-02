// src/services/BookmarkService.ts
// Bookmark service for managing saved locations// Fixed: Proper persistence logic, debounced saves, sync integration

import { eventBus } from '../core/EventBus.ts';
import type { IBookmarkService, Bookmark } from '../core/Application.ts';
import { authService } from './AuthService.ts';
import { syncService } from './SyncService.ts';
import { log } from '../utils/logger.ts';

export class BookmarkService implements IBookmarkService {
  #changeListeners = new Set<(bookmarks: Bookmark[]) => void>();
  #initialized = false;
  #cache: Bookmark[] = [];
  #saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // Subscribe to auth changes
    authService.on('auth:changed', () => this.#refresh());
    // Subscribe to sync changes
    syncService.subscribe('bookmarks', (items) => {
      this.#cache = items as Bookmark[];
      this.#notifyChange();
    });
  }

  async getAll(): Promise<Bookmark[]> {
    if (!this.#initialized) await this.#refresh();
    return [...this.#cache];
  }

  async add(bookmark: Omit<Bookmark, 'id' | 'createdAt'>): Promise<Bookmark> {
    const newBookmark: Bookmark = {
      ...bookmark,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };

    this.#cache = [...this.#cache, newBookmark].sort((a, b) => a.order - b.order);
    this.#notifyChange();
    eventBus.emit('bookmark:add', newBookmark);
    this.#schedulePersist();
    return newBookmark;
  }

  async update(id: string, updates: Partial<Bookmark>): Promise<void> {
    const idx = this.#cache.findIndex(b => b.id === id);
    if (idx >= 0) {
      this.#cache[idx] = { ...this.#cache[idx], ...updates };
      this.#notifyChange();
      this.#schedulePersist();
    }
  }

  async delete(id: string): Promise<void> {
    this.#cache = this.#cache.filter(b => b.id !== id);
    this.#notifyChange();
    eventBus.emit('bookmark:remove', id);
    this.#schedulePersist();
  }

  async reorder(ids: string[]): Promise<void> {
    const placeMap = new Map(this.#cache.map(b => [b.id, b]));
    const reordered = ids.map((id, i) => {
      const bookmark = placeMap.get(id);
      if (bookmark) return { ...bookmark, order: i };
      return null;
    }).filter(Boolean) as Bookmark[];

    // Add any bookmarks not in the list
    for (const bookmark of this.#cache) {
      if (!ids.includes(bookmark.id)) {
        reordered.push({ ...bookmark, order: reordered.length });
      }
    }

    this.#cache = reordered;
    this.#notifyChange();
    eventBus.emit('bookmark:reorder', this.#cache);
    this.#schedulePersist();
  }

  onChange(callback: (bookmarks: Bookmark[]) => void): () => void {
    this.#changeListeners.add(callback);
    callback(this.#cache);
    return () => this.#changeListeners.delete(callback);
  }

  async #refresh(): Promise<void> {
    if (!authService.currentUser) {
      this.#cache = [];
      this.#initialized = true;
      return;
    }

    try {
      const bookmarks = await authService.getPlaces();
      this.#cache = bookmarks.map((b: any) => ({
        id: b.id,
        name: b.name,
        lat: b.lat,
        lng: b.lng,
        label: b.label,
        order: b.order ?? 0,
        createdAt: b.createdAt ?? Date.now(),
      })).sort((a, b) => a.order - b.order);
      this.#initialized = true;
      this.#notifyChange();
    } catch (err) {
      log('BookmarkService refresh error', err);
      this.#cache = [];
      this.#initialized = true;
    }
  }

  #schedulePersist(): void {
    if (this.#saveDebounceTimer) clearTimeout(this.#saveDebounceTimer);
    this.#saveDebounceTimer = setTimeout(() => this.#persist(), 300);
  }

  async #persist(): Promise<void> {
    if (!authService.currentUser) return;
    try {
      // FIX: Properly persist the entire bookmarks array via syncService
      await syncService.set('bookmarks', this.#cache, false);
    } catch (err) {
      log('BookmarkService persist error', err);
    }
  }

  #notifyChange(): void {
    for (const fn of this.#changeListeners) {
      fn([...this.#cache]);
    }
  }

  destroy(): void {
    if (this.#saveDebounceTimer) clearTimeout(this.#saveDebounceTimer);
    this.#changeListeners.clear();
  }
}

export const bookmarkService = new BookmarkService();
export default bookmarkService;
