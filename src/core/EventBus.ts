// src/core/EventBus.ts
// Lightweight typed event bus for decoupled communication
// Fixed: WeakRefs for memory leak prevention, replay buffer for late subscribers, structured logging

import type { AppEvents } from './Types.ts';

type EventName = keyof AppEvents;
type EventPayload<T extends EventName> = AppEvents[T];
type EventCallback<T extends EventName> = (payload: EventPayload<T>) => void;

interface ListenerEntry<T extends EventName> {
  callback: EventCallback<T>;
  once: boolean;
  // WeakRef allows GC if subscriber dies without explicit off()
  weakRef?: WeakRef<EventCallback<T>>;
}

interface ReplayEntry<T extends EventName> {
  payload: EventPayload<T>;
  timestamp: number;
}

export class EventBus {
  #listeners = new Map<EventName, Set<ListenerEntry<any>>>();
  #replayBuffer = new Map<EventName, ReplayEntry<any>[]>();
  #debug = false;
  #maxReplaySize = 50;
  #logLevel: 'none' | 'error' | 'warn' | 'info' | 'debug' = 'warn';

  constructor(debug = false) {
    this.#debug = debug;
    this.#logLevel = debug ? 'debug' : 'warn';
  }

  setLogLevel(level: 'none' | 'error' | 'warn' | 'info' | 'debug'): void {
    this.#logLevel = level;
  }

  #log(level: 'error' | 'warn' | 'info' | 'debug', ...args: any[]): void {
    const levels = { none: 0, error: 1, warn: 2, info: 3, debug: 4 };
    if (levels[level] <= levels[this.#logLevel]) {
      console[level](`[EventBus]`, ...args);
    }
  }

  on<T extends EventName>(event: T, callback: EventCallback<T>): () => void {
    if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
    
    const entry: ListenerEntry<T> = { 
      callback, 
      once: false,
      weakRef: new WeakRef(callback)
    };
    this.#listeners.get(event)!.add(entry);

    this.#log('debug', `Subscribed to ${event}`);
    
    // Replay last event if exists
    const replay = this.#replayBuffer.get(event);
    if (replay && replay.length > 0) {
      const latest = replay[replay.length - 1];
      try { callback(latest.payload); } 
      catch (err) { this.#log('error', `Replay error for ${event}:`, err); }
    }

    return () => this.off(event, callback);
  }

  once<T extends EventName>(event: T, callback: EventCallback<T>): () => void {
    if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
    const entry: ListenerEntry<T> = { callback, once: true };
    this.#listeners.get(event)!.add(entry);
    return () => this.off(event, callback);
  }

  off<T extends EventName>(event: T, callback: EventCallback<T>): void {
    const listeners = this.#listeners.get(event);
    if (!listeners) return;

    for (const entry of listeners) {
      if (entry.callback === callback || entry.weakRef?.deref() === callback) {
        listeners.delete(entry);
        break;
      }
    }
    if (listeners.size === 0) this.#listeners.delete(event);
    this.#log('debug', `Unsubscribed from ${event}`);
  }

  emit<T extends EventName>(event: T, payload: EventPayload<T>): void {
    const listeners = this.#listeners.get(event);
    if (!listeners || listeners.size === 0) {
      this.#log('debug', `No listeners for ${event}`);
    }

    // Store in replay buffer
    const replayEntry: ReplayEntry<T> = { payload, timestamp: Date.now() };
    if (!this.#replayBuffer.has(event)) this.#replayBuffer.set(event, []);
    const buffer = this.#replayBuffer.get(event)!;
    buffer.push(replayEntry);
    if (buffer.length > this.#maxReplaySize) buffer.shift();

    this.#log('debug', `Emitting ${event}`, payload);

    const toRemove: ListenerEntry<any>[] = [];
    for (const entry of listeners) {
      const callback = entry.weakRef?.deref() ?? entry.callback;
      if (!callback) {
        // Dead weak ref — clean up
        toRemove.push(entry);
        continue;
      }
      try { callback(payload); }
      catch (err) { this.#log('error', `Error in ${event} listener:`, err); }
      if (entry.once) toRemove.push(entry);
    }

    for (const entry of toRemove) listeners.delete(entry);
    if (listeners.size === 0) this.#listeners.delete(event);
  }

  hasListeners(event: EventName): boolean {
    return !!this.#listeners.get(event)?.size;
  }

  listenerCount(event: EventName): number {
    return this.#listeners.get(event)?.size ?? 0;
  }

  clear(): void {
    this.#listeners.clear();
    this.#replayBuffer.clear();
  }

  setDebug(enabled: boolean): void {
    this.#debug = enabled;
    this.#logLevel = enabled ? 'debug' : 'warn';
  }

  // For testing/debugging
  getReplayBuffer<T extends EventName>(event: T): ReplayEntry<T>[] {
    return (this.#replayBuffer.get(event) as ReplayEntry<T>[]) ?? [];
  }
}

export const eventBus = new EventBus(false);
export default eventBus;
