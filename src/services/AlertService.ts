// src/services/AlertService.ts
// Alert service for managing weather alerts and notifications

import { eventBus } from '../core/EventBus.ts';
import type { IAlertService, AlertRule, AlertEvent } from '../core/Application.ts';
import { authService } from './AuthService.ts';
import { syncService } from './SyncService.ts';
import { log } from '../utils/logger.ts';

export class AlertService implements IAlertService {
  #rulesListeners = new Set<(rules: AlertRule[]) => void>();
  #eventsListeners = new Set<(events: AlertEvent[]) => void>();
  #initialized = false;
  #rulesCache: AlertRule[] = [];
  #eventsCache: AlertEvent[] = [];

  constructor() {
    authService.on('auth:changed', () => this.#refresh());
    
    syncService.subscribe('alerts', (items) => {
      this.#rulesCache = items as AlertRule[];
      this.#notifyRulesChange();
    });

    syncService.subscribe('alertEvents', (items) => {
      this.#eventsCache = items as AlertEvent[];
      this.#notifyEventsChange();
    });
  }

  async getRules(): Promise<AlertRule[]> {
    if (!this.#initialized) await this.#refresh();
    return [...this.#rulesCache];
  }

  async addRule(rule: Omit<AlertRule, 'id' | 'createdAt'>): Promise<AlertRule> {
    const newRule: AlertRule = {
      ...rule,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };

    this.#rulesCache = [...this.#rulesCache, newRule];
    await this.#persistRules();
    this.#notifyRulesChange();
    return newRule;
  }

  async updateRule(id: string, updates: Partial<AlertRule>): Promise<void> {
    const idx = this.#rulesCache.findIndex(r => r.id === id);
    if (idx >= 0) {
      this.#rulesCache[idx] = { ...this.#rulesCache[idx], ...updates };
      await this.#persistRules();
      this.#notifyRulesChange();
    }
  }

  async deleteRule(id: string): Promise<void> {
    this.#rulesCache = this.#rulesCache.filter(r => r.id !== id);
    await this.#persistRules();
    this.#notifyRulesChange();
  }

  async getEvents(): Promise<AlertEvent[]> {
    if (!this.#initialized) await this.#refresh();
    return [...this.#eventsCache];
  }

  async acknowledgeEvent(id: string): Promise<void> {
    const idx = this.#eventsCache.findIndex(e => e.id === id);
    if (idx >= 0) {
      this.#eventsCache[idx] = { ...this.#eventsCache[idx], acknowledged: true };
      await this.#persistEvents();
      this.#notifyEventsChange();
    }
  }

  onRulesChange(callback: (rules: AlertRule[]) => void): () => void {
    this.#rulesListeners.add(callback);
    callback(this.#rulesCache);
    return () => this.#rulesListeners.delete(callback);
  }

  onEventsChange(callback: (events: AlertEvent[]) => void): () => void {
    this.#eventsListeners.add(callback);
    callback(this.#eventsCache);
    return () => this.#eventsListeners.delete(callback);
  }

  /**
   * Check weather data against alert rules
   */
  async checkWeather(data: any): Promise<void> {
    if (!authService.currentUser) return;

    for (const rule of this.#rulesCache) {
      if (!rule.enabled) continue;

      const triggered = this.#evaluateRule(rule, data);
      if (triggered) {
        await this.#triggerAlert(rule, data);
      }
    }
  }

  #evaluateRule(rule: AlertRule, data: any): boolean {
    let value: number | undefined;

    switch (rule.type) {
      case 'temperature':
        value = data.current?.temperature;
        break;
      case 'precipitation':
        value = data.current?.precipitation || data.hourly?.precipitation?.[0];
        break;
      case 'wind':
        value = data.current?.windspeed;
        break;
      case 'aqi':
        value = data.hourly?.european_aqi?.[0];
        break;
      case 'weathercode':
        value = data.current?.weathercode;
        break;
    }

    if (value === undefined) return false;

    switch (rule.condition) {
      case 'above':
        return value > rule.value;
      case 'below':
        return value < rule.value;
      case 'equals':
        return value === rule.value;
    }
  }

  async #triggerAlert(rule: AlertRule, data: any): Promise<void> {
    // Check if we already have an unacknowledged event for this rule recently
    const recentEvent = this.#eventsCache.find(e => 
      e.ruleId === rule.id && 
      !e.acknowledged && 
      Date.now() - e.createdAt < 60 * 60 * 1000 // 1 hour
    );

    if (recentEvent) return;

    const event: AlertEvent = {
      id: crypto.randomUUID(),
      ruleId: rule.id,
      placeId: rule.placeId,
      message: this.#generateMessage(rule, data),
      severity: this.#getSeverity(rule, data),
      acknowledged: false,
      createdAt: Date.now(),
    };

    this.#eventsCache = [event, ...this.#eventsCache].slice(0, 100); // Keep last 100
    await this.#persistEvents();
    this.#notifyEventsChange();
    eventBus.emit('alert:trigger', event);
  }

  #generateMessage(rule: AlertRule, data: any): string {
    const value = this.#evaluateRule(rule, data) 
      ? (rule.type === 'temperature' ? data.current?.temperature 
         : rule.type === 'wind' ? data.current?.windspeed 
         : rule.type === 'precipitation' ? data.current?.precipitation 
         : rule.type === 'aqi' ? data.hourly?.european_aqi?.[0] 
         : data.current?.weathercode)
      : rule.value;

    const unit = rule.type === 'temperature' ? '°C' 
      : rule.type === 'wind' ? 'km/h' 
      : rule.type === 'precipitation' ? 'mm' 
      : rule.type === 'aqi' ? 'AQI' 
      : '';

    return `${rule.type.charAt(0).toUpperCase() + rule.type.slice(1)} ${rule.condition} ${rule.value}${unit} (current: ${value}${unit})`;
  }

  #getSeverity(rule: AlertRule, data: any): 'info' | 'warning' | 'critical' {
    // Simple severity logic - can be enhanced
    if (rule.type === 'weathercode') {
      const code = data.current?.weathercode;
      if (code >= 95) return 'critical'; // Thunderstorm
      if (code >= 80) return 'warning'; // Rain showers
    }
    if (rule.type === 'aqi') {
      const aqi = data.hourly?.european_aqi?.[0];
      if (aqi > 100) return 'critical';
      if (aqi > 50) return 'warning';
    }
    return 'info';
  }

  async #refresh(): Promise<void> {
    if (!authService.currentUser) {
      this.#rulesCache = [];
      this.#eventsCache = [];
      this.#initialized = true;
      return;
    }

    try {
      const [rules, events] = await Promise.all([
        authService.getAlerts(),
        authService.getAlertEvents(),
      ]);

      this.#rulesCache = rules.map((r: any) => ({
        id: r.id,
        placeId: r.placeId,
        type: r.type,
        condition: r.condition,
        value: r.value,
        enabled: r.enabled,
        createdAt: r.createdAt,
      }));

      this.#eventsCache = events.map((e: any) => ({
        id: e.id,
        ruleId: e.ruleId,
        placeId: e.placeId,
        message: e.message,
        severity: e.severity,
        acknowledged: e.acknowledged,
        createdAt: e.createdAt,
      }));

      this.#initialized = true;
      this.#notifyRulesChange();
      this.#notifyEventsChange();
    } catch (err) {
      log('AlertService refresh error', err);
      this.#rulesCache = [];
      this.#eventsCache = [];
      this.#initialized = true;
    }
  }

  async #persistRules(): Promise<void> {
    if (!authService.currentUser) return;
    try {
      await syncService.set('alerts', this.#rulesCache, false);
    } catch (err) {
      log('AlertService persist rules error', err);
    }
  }

  async #persistEvents(): Promise<void> {
    if (!authService.currentUser) return;
    try {
      await syncService.set('alertEvents', this.#eventsCache, false);
    } catch (err) {
      log('AlertService persist events error', err);
    }
  }

  #notifyRulesChange(): void {
    for (const fn of this.#rulesListeners) {
      fn([...this.#rulesCache]);
    }
  }

  #notifyEventsChange(): void {
    for (const fn of this.#eventsListeners) {
      fn([...this.#eventsCache]);
    }
  }
}

export const alertService = new AlertService();
export default alertService;
