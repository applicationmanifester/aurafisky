// src/services/GeocodeService.ts
// Geocoding service using Open-Meteo and Nominatim APIs
// Extracted from the monolithic app.js

import { eventBus } from '../core/EventBus';
import type { IGeocodeService, Location, ServiceStatus } from '../core/Types';
import { API_ENDPOINTS, GEOCODE_CACHE_MAX_ENTRIES } from '../core/Constants';
import { getGeocodeLRU, saveGeocodeLRU } from '../../modules/storage';

interface CacheEntry {
  data: Location;
  timestamp: number;
}

export class GeocodeService implements IGeocodeService {
  #cache = new Map<string, CacheEntry>();
  #status: ServiceStatus = { status: 'idle' };
  #abortController: AbortController | null = null;

  get status(): ServiceStatus {
    return this.#status;
  }

  /**
   * Search for locations by query string
   */
  async search(query: string): Promise<Location[]> {
    if (!query.trim()) return [];

    this.#status = { status: 'loading' };

    // Check cache first
    const cacheKey = query.toLowerCase().trim();
    const cached = this.#cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 24 * 60 * 60 * 1000) { // 24h cache
      this.#status = { status: 'success', lastUpdated: cached.timestamp };
      return [cached.data];
    }

    // Abort any in-flight request
    if (this.#abortController) {
      this.#abortController.abort();
    }
    this.#abortController = new AbortController();

    try {
      const results = await this.#searchOpenMeteo(query, this.#abortController.signal);
      
      if (results.length > 0) {
        // Cache the first result
        this.#cache.set(cacheKey, {
          data: results[0],
          timestamp: Date.now(),
        });
        this.#enforceCacheLimit();
        saveGeocodeLRU(results[0]);
      }

      this.#status = { status: 'success', lastUpdated: Date.now() };
      return results;
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        return [];
      }
      this.#status = { status: 'error', error: error as Error };
      eventBus.emit('geocode:error', { error, query });
      return [];
    }
  }

  async #searchOpenMeteo(query: string, signal: AbortSignal): Promise<Location[]> {
    const params = new URLSearchParams({
      name: query,
      count: '10',
      language: 'en',
      format: 'json',
    });

    const response = await fetch(`${API_ENDPOINTS.OPEN_METEO_GEOCODING}?${params}`, { signal });
    
    if (!response.ok) {
      throw new Error(`Geocoding API error: ${response.status}`);
    }

    const json = await response.json();
    
    if (!json.results || !Array.isArray(json.results)) {
      return [];
    }

    return json.results.map((r: any) => ({
      lat: r.latitude,
      lng: r.longitude,
      name: this.#formatName(r),
      country: r.country,
      admin1: r.admin1,
      timezone: r.timezone,
      type: this.#inferType(r),
    }));
  }

  /**
   * Reverse geocode coordinates to location
   */
  async reverseGeocode(lat: number, lng: number): Promise<Location | null> {
    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    
    // Check memory cache
    const cached = this.#cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 24 * 60 * 60 * 1000) {
      return cached.data;
    }

    // Check persistent cache
    const persistentCached = getGeocodeLRU();
    const found = persistentCached.find((c: any) => 
      Math.abs(c.lat - lat) < 0.001 && Math.abs(c.lng - lng) < 0.001
    );
    if (found) {
      const location = {
        lat: found.lat,
        lng: found.lng,
        name: found.name,
        country: found.country,
        admin1: found.admin1,
        timezone: found.timezone,
      };
      this.#cache.set(cacheKey, { data: location, timestamp: Date.now() });
      return location;
    }

    try {
      // Use Nominatim for reverse geocoding
      const params = new URLSearchParams({
        lat: lat.toString(),
        lon: lng.toString(),
        format: 'json',
        addressdetails: '1',
        'accept-language': 'en',
      });

      const response = await fetch(`${API_ENDPOINTS.NOMINATIM_REVERSE}?${params}`);
      
      if (!response.ok) {
        throw new Error(`Nominatim error: ${response.status}`);
      }

      const json = await response.json();
      
      if (!json.address) {
        return { lat, lng, name: `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}` };
      }

      const location = {
        lat,
        lng,
        name: json.display_name || this.#formatAddress(json.address),
        country: json.address.country,
        admin1: json.address.state || json.address.province,
        timezone: json.timezone,
      };

      // Cache it
      this.#cache.set(cacheKey, { data: location, timestamp: Date.now() });
      this.#enforceCacheLimit();
      saveGeocodeLRU(location);

      return location;
    } catch (error) {
      console.warn('Reverse geocode failed:', error);
      return { lat, lng, name: `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}` };
    }
  }

  /**
   * Get cached geocode result
   */
  getCachedGeocode(lat: number, lng: number): Location | null {
    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = this.#cache.get(cacheKey);
    if (cached) return cached.data;

    const persistentCached = getGeocodeLRU();
    const found = persistentCached.find((c: any) => 
      Math.abs(c.lat - lat) < 0.001 && Math.abs(c.lng - lng) < 0.001
    );
    return found || null;
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.#cache.clear();
  }

  #formatName(result: any): string {
    const parts = [];
    if (result.name) parts.push(result.name);
    if (result.admin1 && result.admin1 !== result.name) parts.push(result.admin1);
    if (result.country) parts.push(result.country);
    return parts.join(', ');
  }

  #formatAddress(address: any): string {
    const parts = [];
    if (address.city || address.town || address.village) {
      parts.push(address.city || address.town || address.village);
    }
    if (address.state || address.province) {
      parts.push(address.state || address.province);
    }
    if (address.country) {
      parts.push(address.country);
    }
    return parts.join(', ') || 'Unknown location';
  }

  #inferType(result: any): 'city' | 'poi' | 'address' {
    if (result.feature_class === 'place') return 'city';
    if (result.feature_class === 'poi' || result.feature_class === 'tourism') return 'poi';
    return 'address';
  }

  #enforceCacheLimit(): void {
    if (this.#cache.size > GEOCODE_CACHE_MAX_ENTRIES) {
      // Remove oldest entries
      const entries = Array.from(this.#cache.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      const toRemove = entries.slice(0, this.#cache.size - GEOCODE_CACHE_MAX_ENTRIES);
      for (const [key] of toRemove) {
        this.#cache.delete(key);
      }
    }
  }
}

export const geocodeService = new GeocodeService();
export default geocodeService;
