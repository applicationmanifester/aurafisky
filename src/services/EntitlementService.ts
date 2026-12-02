// src/services/EntitlementService.ts
// Entitlement service for managing user tiers and feature access

import { eventBus } from '../core/EventBus.ts';
import { authService } from './AuthService.ts';
import { syncService } from './SyncService.ts';
import { FEATURES } from '../config/constants.ts';

interface Entitlement {
  tier: 'free' | 'pro' | 'trial';
  trialEndsAt?: number;
  subscriptionId?: string;
}

let cachedEntitlement: Entitlement = { tier: 'free' };
let listeners = new Set<(ent: Entitlement) => void>();

function updateFromProfile(notify = true): void {
  const profile = authService.profile;
  if (profile) {
    const oldTier = cachedEntitlement.tier;
    cachedEntitlement = {
      tier: profile.tier === 'team' ? 'pro' : profile.tier,
      trialEndsAt: undefined,
      subscriptionId: undefined,
    };
    if (notify && oldTier !== cachedEntitlement.tier) {
      for (const fn of listeners) fn(cachedEntitlement);
    }
  }
}

// Listen for auth changes
authService.on('auth:changed', () => updateFromProfile(true));
// Listen for preference changes (tier upgrades)
authService.on('preferences:changed', () => updateFromProfile(true));

// Also subscribe to sync service for any entitlement doc changes
syncService.subscribeDoc('entitlement', (ent: any) => {
  if (ent) {
    cachedEntitlement = ent;
    for (const fn of listeners) fn(ent);
  }
});

export const entitlementService = {
  async getAll(): Promise<Entitlement> {
    updateFromProfile(false);
    return cachedEntitlement;
  },

  subscribe(callback: (ent: Entitlement) => void): () => void {
    listeners.add(callback);
    callback(cachedEntitlement);
    return () => {
      listeners.delete(callback);
    };
  },

  async canAddBookmark(currentCount: number): Promise<boolean> {
    const ent = await this.getAll();
    if (ent.tier === 'pro' || ent.tier === 'trial') return true;
    return currentCount < 3;
  },

  async canAddAlert(currentCount: number): Promise<boolean> {
    const ent = await this.getAll();
    if (ent.tier === 'pro' || ent.tier === 'trial') return true;
    return currentCount < 3;
  },

  hasFeature(feature: string): boolean {
    const ent = cachedEntitlement;
    if (ent.tier === 'pro' || ent.tier === 'trial') return true;
    return false;
  },

  async upgrade(tier: 'pro' | 'trial'): Promise<{ success: boolean; error?: string }> {
    try {
      await authService.upgradeTier(tier);
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  },

  getTier(): 'free' | 'pro' | 'trial' {
    return cachedEntitlement.tier;
  },
};

export default entitlementService;
