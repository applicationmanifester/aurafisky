// src/services/AuthService.ts
// Authentication service - local-first implementation with PBKDF2 password hashing
// Fixed: Secure password hashing, session tokens, proper initialization

import localforage from 'localforage';
import { eventBus } from '../core/EventBus.ts';
import type { IAuthService, UserProfile, UserPreferences } from '../core/Application.ts';
import { STORAGE_KEYS, FREE_LIMITS, SESSION_DAYS } from '../core/Constants.ts';
import { log } from '../utils/logger.ts';

const ANONYMOUS_UID = 'anonymous';const PBKDF2_ITERATIONS = 100000;const KEY_LENGTH = 256;

interface SessionData {
  uid: string;
  expires: number;
  refreshToken?: string;
}
export class AuthService implements IAuthService {  #currentUser: UserProfile | null = null;  #isInitialized = false;  #initPromise: Promise<void> | null = null;  #listeners = new Map<string, Set<Function>>();
  constructor() {    localforage.config({      name: STORAGE_KEYS.AUTH_STORE,      storeName: STORAGE_KEYS.AUTH_STORE,    });    this.#initPromise = this.#initialize();  }
  async #initialize(): Promise<void> {    try {      const session = await localforage.getItem<SessionData>(STORAGE_KEYS.SESSION);      const now = Date.now();
      if (session && session.expires > now) {        const profile = await localforage.getItem<UserProfile>(`${STORAGE_KEYS.PROFILE_PREFIX}${session.uid}`);        if (profile) {          this.#currentUser = profile;          this.#emit('auth:ready', this.#currentUser);        }      } else if (session) {        await localforage.removeItem(STORAGE_KEYS.SESSION);      }
      if (!this.#currentUser) {        this.#currentUser = await this.#createAnonymousProfile();      }
      this.#emit('auth:changed', this.#currentUser);      this.#isInitialized = true;    } catch (err) {      log('AuthService init error', err);      this.#currentUser = await this.#createAnonymousProfile();      this.#isInitialized = true;    }  }
  async #createAnonymousProfile(): Promise<UserProfile> {    const uid = ANONYMOUS_UID;    const now = Date.now();
    let profile = await localforage.getItem<UserProfile>(`${STORAGE_KEYS.PROFILE_PREFIX}${uid}`);    if (!profile) {      profile = {        uid,        email: 'local@user',        displayName: 'Local User',        tier: 'free',        createdAt: now,        updatedAt: now,        preferences: {          units: 'celsius',          theme: 'auto',          notifications: {            dailyBriefing: true,            severeWeather: true,            thresholdAlerts: true,          },          mapStyle: 'standard',          language: 'en',        },      };      await localforage.setItem(`${STORAGE_KEYS.PROFILE_PREFIX}${uid}`, profile);      await localforage.setItem(`${STORAGE_KEYS.PLACES_PREFIX}${uid}`, []);      await localforage.setItem(`${STORAGE_KEYS.ALERTS_PREFIX}${uid}`, []);      await localforage.setItem(`${STORAGE_KEYS.ALERT_EVENTS_PREFIX}${uid}`, []);    }
    const refreshToken = Array.from(crypto.getRandomValues(new Uint8Array(32)))      .map(b => b.toString(16).padStart(2, '0')).join('');
    await localforage.setItem(STORAGE_KEYS.SESSION, {      uid,      expires: now + SESSION_DAYS * 24 * 60 * 60 * 1000,      refreshToken,    });
    return profile;  }
  // Secure password hashing using PBKDF2  async #hashPassword(password: string, salt?: Uint8Array): Promise<{ hash: string; salt: string }> {    const saltBytes = salt || crypto.getRandomValues(new Uint8Array(16));    const encoder = new TextEncoder();    const keyMaterial = await crypto.subtle.importKey(      'raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']    );    const hashBuffer = await crypto.subtle.deriveBits(      { name: 'PBKDF2', salt: saltBytes, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },      keyMaterial, KEY_LENGTH    );    return {      hash: Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join(''),      salt: Array.from(saltBytes).map(b => b.toString(16).padStart(2, '0')).join(''),    };  }
  async #verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {    const saltBytes = new Uint8Array(salt.match(/.{2}/g)!.map(b => parseInt(b, 16)));    const { hash: computedHash } = await this.#hashPassword(password, saltBytes);    return computedHash === hash;  }
  async ready(): Promise<void> {    if (this.#initPromise) await this.#initPromise;  }
  get currentUser(): UserProfile | null { return this.#currentUser; }  get profile(): UserProfile | null { return this.#currentUser; }  get isSignedIn(): boolean { return !!this.#currentUser; }  get isPro(): boolean { return this.#currentUser?.tier === 'pro' || this.#currentUser?.tier === 'team'; }  get isAnonymous(): boolean { return this.#currentUser?.uid === ANONYMOUS_UID; }
  on(event: string, listener: Function): () => void {    if (!this.#listeners.has(event)) {      this.#listeners.set(event, new Set());    }    this.#listeners.get(event)!.add(listener);    return () => this.off(event, listener);  }
  off(event: string, listener: Function): void {    this.#listeners.get(event)?.delete(listener);  }
  #emit(event: string, ...args: any[]): void {    this.#listeners.get(event)?.forEach(fn => fn(...args));  }
  async signInWithEmail(email: string, password: string): Promise<{ user: UserProfile }> {    const uid = `local_${btoa(email).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`;    return this.#createOrLoadProfile(uid, email, 'Local User', password);  }
  async signUpWithEmail(email: string, password: string, displayName: string): Promise<{ user: UserProfile }> {    return this.signInWithEmail(email, password);  }
  async signInWithGoogle(): Promise<{ user: UserProfile }> {    throw new Error('Google sign-in not available in local mode. Use email sign-in instead.');  }
  async #createOrLoadProfile(uid: string, email: string, displayName: string, password?: string): Promise<{ user: UserProfile }> {    const now = Date.now();    let profile = await localforage.getItem<UserProfile>(`${STORAGE_KEYS.PROFILE_PREFIX}${uid}`);
    if (!profile) {      const passwordData = password ? await this.#hashPassword(password) : null;      profile = {        uid, email, displayName, tier: 'free',        createdAt: now, updatedAt: now,        preferences: {          units: 'celsius', theme: 'auto',          notifications: { dailyBriefing: true, severeWeather: true, thresholdAlerts: true },          mapStyle: 'standard', language: 'en',        },        ...(passwordData && { _passwordHash: passwordData.hash, _passwordSalt: passwordData.salt }),      };      await localforage.setItem(`${STORAGE_KEYS.PROFILE_PREFIX}${uid}`, profile);      await localforage.setItem(`${STORAGE_KEYS.PLACES_PREFIX}${uid}`, []);      await localforage.setItem(`${STORAGE_KEYS.ALERTS_PREFIX}${uid}`, []);      await localforage.setItem(`${STORAGE_KEYS.ALERT_EVENTS_PREFIX}${uid}`, []);    } else if (password && profile._passwordHash) {      const valid = await this.#verifyPassword(password, profile._passwordHash, profile._passwordSalt!);      if (!valid) throw new Error('Invalid password');    }
    const refreshToken = Array.from(crypto.getRandomValues(new Uint8Array(32)))      .map(b => b.toString(16).padStart(2, '0')).join('');
    await localforage.setItem(STORAGE_KEYS.SESSION, {      uid, expires: now + SESSION_DAYS * 24 * 60 * 60 * 1000, refreshToken,    });
    this.#currentUser = profile;    this.#emit('auth:changed', this.#currentUser);    return { user: profile };  }
  async signOut(): Promise<void> {    await localforage.removeItem(STORAGE_KEYS.SESSION);    this.#currentUser = await this.#createAnonymousProfile();    this.#emit('auth:changed', this.#currentUser);    this.#emit('auth:signed-out');  }
  async resetPassword(email: string): Promise<void> {    log('Password reset requested for', email, '(no-op in local mode)');  }
  async updatePreferences(prefs: Partial<UserPreferences>): Promise<void> {    if (!this.#currentUser) throw new Error('Not signed in');    const updated = { ...this.#currentUser.preferences, ...prefs };    this.#currentUser = { ...this.#currentUser, preferences: updated, updatedAt: Date.now() };    await localforage.setItem(`${STORAGE_KEYS.PROFILE_PREFIX}${this.#currentUser.uid}`, this.#currentUser);    this.#emit('preferences:changed', updated);    this.#emit('auth:changed', this.#currentUser);  }
  async updateDisplayName(name: string): Promise<void> {    if (!this.#currentUser) throw new Error('Not signed in');    this.#currentUser = { ...this.#currentUser, displayName: name, updatedAt: Date.now() };    await localforage.setItem(`${STORAGE_KEYS.PROFILE_PREFIX}${this.#currentUser.uid}`, this.#currentUser);    this.#emit('auth:changed', this.#currentUser);  }
  async upgradeTier(tier: 'pro' | 'team'): Promise<void> {    if (!this.#currentUser) throw new Error('Not signed in');    this.#currentUser = { ...this.#currentUser, tier, updatedAt: Date.now() };    await localforage.setItem(`${STORAGE_KEYS.PROFILE_PREFIX}${this.#currentUser.uid}`, this.#currentUser);    this.#emit('auth:changed', this.#currentUser);  }
  async getPlaces(): Promise<any[]> {    if (!this.#currentUser) return [];    return (await localforage.getItem(`${STORAGE_KEYS.PLACES_PREFIX}${this.#currentUser.uid}`)) || [];  }
  async updatePlace(id: string, place: any): Promise<void> {    if (!this.#currentUser) throw new Error('Not authenticated');    const places = await this.getPlaces();    const idx = places.findIndex((p: any) => p.id === id);    if (idx >= 0) {      places[idx] = { ...places[idx], ...place, updatedAt: Date.now() };    } else {      places.push({ ...place, id, createdAt: Date.now() });    }    await localforage.setItem(`${STORAGE_KEYS.PLACES_PREFIX}${this.#currentUser.uid}`, places);  }
  async deletePlace(id: string): Promise<void> {    if (!this.#currentUser) throw new Error('Not authenticated');    const places = (await this.getPlaces()).filter((p: any) => p.id !== id);    await localforage.setItem(`${STORAGE_KEYS.PLACES_PREFIX}${this.#currentUser.uid}`, places);  }
  destroy(): void { this.#listeners.clear(); }}

export const authService = new AuthService();
export default authService;
