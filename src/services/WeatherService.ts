// src/services/WeatherService.ts
// Weather service implementation using Open-Meteo API
// Fixed: Request deduplication, stale-while-revalidate, proper cache management

import { eventBus } from '../core/EventBus.ts';
import type { IWeatherService, ServiceStatus, WeatherData, Coordinates } from '../core/Application.ts';
import { API_ENDPOINTS, FORECAST_CACHE_TTL_MS } from '../core/Constants.ts';
import { getCachedForecast, saveCachedForecast } from '@modules/storage.js';
import { clearOpenMeteoRateLimit } from '@modules/openmeteo-guard.js';

interface CacheEntry {
  data: WeatherData;
  timestamp: number;
  coords: Coordinates;
}

// In-flight request deduplication
interface InflightRequest {
  promise: Promise<WeatherData>;
  abortController: AbortController;
}

export class WeatherService implements IWeatherService {
  #memoryCache = new Map<string, CacheEntry>();
  #inflightRequests = new Map<string, InflightRequest>();
  #status: ServiceStatus = { status: 'idle' };
  #currentCoords: Coordinates | null = null;
  #updateCallbacks = new Set<(data: WeatherData) => void>();

  get status(): ServiceStatus { return this.#status; }

  onUpdate(callback: (data: WeatherData) => void): () => void {
    this.#updateCallbacks.add(callback);
    return () => this.#updateCallbacks.delete(callback);
  }

  #getCacheKey(lat: number, lng: number): string {
    // Round to ~1km precision to increase cache hits
    return `${Math.round(lat * 100) / 100},${Math.round(lng * 100) / 100}`;
  }

  async getForecast(lat: number, lng: number): Promise<WeatherData> {
    this.#status = { status: 'loading' };
    this.#currentCoords = { lat, lng };
    const cacheKey = this.#getCacheKey(lat, lng);

    // 1. Check memory cache (fresh)
    const memCached = this.#memoryCache.get(cacheKey);
    if (memCached && Date.now() - memCached.timestamp < FORECAST_CACHE_TTL_MS) {
      this.#status = { status: 'success', lastUpdated: memCached.timestamp };
      eventBus.emit('weather:cached', memCached.data);
      this.#notifyUpdate(memCached.data);
      return memCached.data;
    }

    // 2. Check persistent cache (stale-while-revalidate)
    const persistentCached = getCachedForecast(lat, lng);
    if (persistentCached) {
      const cachedEntry: CacheEntry = {
        data: persistentCached,
        timestamp: persistentCached.current.time ? Date.parse(persistentCached.current.time) : Date.now(),
        coords: { lat, lng },
      };
      this.#memoryCache.set(cacheKey, cachedEntry);
      this.#status = { status: 'success', lastUpdated: Date.now() };
      eventBus.emit('weather:cached', persistentCached);
      this.#notifyUpdate(persistentCached);

      // Trigger background refresh if stale (> 10 min)
      if (Date.now() - cachedEntry.timestamp > 10 * 60 * 1000) {
        this.#fetchAndCache(lat, lng, cacheKey).catch(() => {});
      }
      return persistentCached;
    }

    // 3. Fetch with deduplication
    return this.#fetchAndCache(lat, lng, cacheKey);
  }

  async #fetchAndCache(lat: number, lng: number, cacheKey: string): Promise<WeatherData> {
    // Deduplicate concurrent requests for same coords
    const existing = this.#inflightRequests.get(cacheKey);
    if (existing) {
      try {
        return await existing.promise;
      } catch {
        // If failed, fall through to new request
      }
    }

    const abortController = new AbortController();
    const promise = this.#doFetch(lat, lng, abortController.signal);
    
    this.#inflightRequests.set(cacheKey, { promise, abortController });

    try {
      const data = await promise;
      
      // Cache in memory
      this.#memoryCache.set(cacheKey, { data, timestamp: Date.now(), coords: { lat, lng } });
      
      // Cache persistently (fire-and-forget)
      saveCachedForecast(lat, lng, data).catch(err => 
        console.warn('[WeatherService] Persistent cache save failed:', err)
      );

      this.#status = { status: 'success', lastUpdated: Date.now() };
      eventBus.emit('weather:update', data);
      this.#notifyUpdate(data);
      
      return data;
    } catch (error) {
      if ((error as Error).name === 'AbortError') throw error;
      this.#status = { status: 'error', error: error as Error };
      eventBus.emit('weather:error', { error, coords: { lat, lng } });
      throw error;
    } finally {
      this.#inflightRequests.delete(cacheKey);
    }
  }

  async #doFetch(lat: number, lng: number, signal: AbortSignal): Promise<WeatherData> {
    const params = new URLSearchParams({
      latitude: lat.toString(),
      longitude: lng.toString(),
      hourly: [
        'temperature_2m', 'relativehumidity_2m', 'precipitation_probability',
        'precipitation', 'weathercode', 'windspeed_10m', 'winddirection_10m',
        'cloudcover', 'visibility', 'uvindex', 'surfacepressure',
        'windspeed_80m', 'winddirection_80m'
      ].join(','),
      daily: [
        'weathercode', 'temperature_2m_max', 'temperature_2m_min',
        'precipitation_sum', 'precipitation_probability_max',
        'windspeed_10m_max', 'winddirection_10m_dominant',
        'uvindex_max', 'sunrise', 'sunset'
      ].join(','),
      current_weather: 'true',
      timezone: 'auto',
      forecast_days: '7',
    });

    const response = await fetch(`${API_ENDPOINTS.OPEN_METEO_FORECAST}?${params}`, { signal });
    
    if (!response.ok) {
      if (response.status === 429) {
        clearOpenMeteoRateLimit();
        throw new Error('Rate limited. Please try again later.');
      }
      throw new Error(`Weather API error: ${response.status}`);
    }

    const json = await response.json();
    return this.#transformResponse(json);
  }

  #transformResponse(json: any): WeatherData {
    const current = json.current_weather;
    const hourly = json.hourly;
    const daily = json.daily;

    return {
      current: {
        temperature: current.temperature,
        windspeed: current.windspeed,
        winddirection: current.winddirection,
        weathercode: current.weathercode,
        is_day: current.is_day,
        time: current.time,
      },
      hourly: {
        time: hourly.time,
        temperature_2m: hourly.temperature_2m,
        relativehumidity_2m: hourly.relativehumidity_2m,
        precipitation_probability: hourly.precipitation_probability,
        precipitation: hourly.precipitation,
        weathercode: hourly.weathercode,
        windspeed_10m: hourly.windspeed_10m,
        winddirection_10m: hourly.winddirection_10m,
        cloudcover: hourly.cloudcover,
        visibility: hourly.visibility,
        uvindex: hourly.uvindex,
        surfacepressure: hourly.surfacepressure,
        windspeed_80m: hourly.windspeed_80m,
        winddirection_80m: hourly.winddirection_80m,
      },
      daily: {
        time: daily.time,
        weathercode: daily.weathercode,
        temperature_2m_max: daily.temperature_2m_max,
        temperature_2m_min: daily.temperature_2m_min,
        precipitation_sum: daily.precipitation_sum,
        precipitation_probability_max: daily.precipitation_probability_max,
        windspeed_10m_max: daily.windspeed_10m_max,
        winddirection_10m_dominant: daily.winddirection_10m_dominant,
        uvindex_max: daily.uvindex_max,
        sunrise: daily.sunrise,
        sunset: daily.sunset,
      },
      timezone: json.timezone,
      timezone_abbreviation: json.timezone_abbreviation,
      elevation: json.elevation,
    };
  }

  getCachedForecast(lat: number, lng: number): WeatherData | null {
    const cacheKey = this.#getCacheKey(lat, lng);
    const entry = this.#memoryCache.get(cacheKey);
    if (entry) return entry.data;
    return getCachedForecast(lat, lng);
  }

  clearCache(): void {
    this.#memoryCache.clear();
    // Note: persistent cache cleared via storage module if needed
  }

  #notifyUpdate(data: WeatherData): void {
    for (const cb of this.#updateCallbacks) {
      try { cb(data); } catch (err) { console.error('[WeatherService] Update callback error:', err); }
    }
  }

  // Cleanup on destroy
  destroy(): void {
    for (const [, req] of this.#inflightRequests) {
      req.abortController.abort();
    }
    this.#inflightRequests.clear();
    this.#memoryCache.clear();
    this.#updateCallbacks.clear();
  }
}

export const weatherService = new WeatherService();
export default weatherService;
