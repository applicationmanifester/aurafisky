// src/core/Application.ts
// Main application orchestrator - replaces the monolithic app.js
// Uses dependency injection and modular architecture

import { eventBus } from './EventBus.ts';
import type { 
  Location, 
  WeatherData, 
  Bookmark, 
  AlertRule, 
  AlertEvent, 
  UserProfile, 
  UserPreferences,
  SyncStatus,
  MapMode,
  Toast,
  UnitSystem,
  Theme,
} from './Types.ts';
import type { ServiceStatus, Coordinates } from './Types.ts';

// Service interfaces (to be implemented by concrete services)
export interface IMapService {
  init(containerId: string): Promise<void>;
  destroy(): void;
  setCenter(lat: number, lng: number): void;
  setZoom(zoom: number): void;
  setStyle(style: MapMode): void;
  getCenter(): Location | null;
  getZoom(): number;
  onClick(callback: (coord: Location) => void): () => void;
  addMarker(location: Location, options?: MarkerOptions): void;
  removeMarker(id: string): void;
  clearMarkers(): void;
  setOpacity(opacity: number): void;
  showTerrain(show: boolean): void;
  showLabels(show: boolean): void;
  getMapInstance(): any; // For radar integration
}

export interface MarkerOptions {
  id?: string;
  draggable?: boolean;
  icon?: string;
  className?: string;
}

export interface IWeatherService {
  getForecast(lat: number, lng: number): Promise<WeatherData>;
  getAirQuality(lat: number, lng: number): Promise<any>;
  getCachedForecast(lat: number, lng: number): WeatherData | null;
  clearCache(): void;
  readonly status: ServiceStatus;
  onUpdate?(callback: (data: WeatherData) => void): () => void;
}

export interface IGeocodeService {
  search(query: string): Promise<Location[]>;
  reverseGeocode(lat: number, lng: number): Promise<Location | null>;
  getCachedGeocode(lat: number, lng: number): Location | null;
}

export interface IAuthService {
  ready(): Promise<void>;
  readonly currentUser: UserProfile | null;
  readonly profile: UserProfile | null;
  readonly isSignedIn: boolean;
  readonly isPro: boolean;
  readonly isAnonymous: boolean;
  signInWithEmail(email: string, password: string): Promise<{ user: UserProfile }>;
  signUpWithEmail(email: string, password: string, displayName: string): Promise<{ user: UserProfile }>;
  signOut(): Promise<void>;
  updatePreferences(prefs: Partial<UserPreferences>): Promise<void>;
  updateDisplayName(name: string): Promise<void>;
  upgradeTier(tier: 'pro' | 'team'): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): () => void;
  off(event: string, listener: (...args: any[]) => void): void;
  getPlaces(): Promise<any[]>;
  updatePlace(id: string, place: any): Promise<void>;
  deletePlace(id: string): Promise<void>;
}

export interface ISyncService {
  readonly status: SyncStatus;
  readonly isOnline: boolean;
  readonly isAuthenticated: boolean;
  onStatusChange(callback: (status: SyncStatus) => void): () => void;
  get(path: string): Promise<any>;
  getAll(path: string, constraints?: any[]): Promise<any[]>;
  set(path: string, data: any, merge?: boolean): Promise<void>;
  update(path: string, data: any): Promise<void>;
  delete(path: string): Promise<void>;
  subscribe(path: string, callback: (items: any[]) => void, constraints?: any[]): () => void;
  flush(): Promise<void>;
}

export interface IBookmarkService {
  getAll(): Promise<Bookmark[]>;
  add(bookmark: Omit<Bookmark, 'id' | 'createdAt'>): Promise<Bookmark>;
  update(id: string, updates: Partial<Bookmark>): Promise<void>;
  delete(id: string): Promise<void>;
  reorder(ids: string[]): Promise<void>;
  onChange(callback: (bookmarks: Bookmark[]) => void): () => void;
}

export interface IAlertService {
  getRules(): Promise<AlertRule[]>;
  addRule(rule: Omit<AlertRule, 'id' | 'createdAt'>): Promise<AlertRule>;
  updateRule(id: string, updates: Partial<AlertRule>): Promise<void>;
  deleteRule(id: string): Promise<void>;
  getEvents(): Promise<AlertEvent[]>;
  acknowledgeEvent(id: string): Promise<void>;
  checkWeather(data: WeatherData): Promise<void>;
  onRulesChange(callback: (rules: AlertRule[]) => void): () => void;
  onEventsChange(callback: (events: AlertEvent[]) => void): () => void;
}

export interface IUIService {
  showToast(toast: Toast): void;
  showLoading(message?: string): void;
  hideLoading(): void;
  setLoadingProgress(percent: number, message?: string): void;
  showError(message: string, retry?: () => void): void;
  confirm(message: string): Promise<boolean>;
  togglePanel(panelId: string, show?: boolean): void;
  setTheme(theme: Theme): void;
  setLanguage(lang: string): void;
}

export interface IParticleService {
  init(canvas: HTMLCanvasElement): void;
  setEffect(type: 'none' | 'rain' | 'snow' | 'wind' | 'storm'): void;
  updateWeather(code: number, intensity: number): void;
  destroy(): void;
}

export interface IAudioService {
  init(): void;
  play(type: 'rain' | 'thunder' | 'wind' | 'birds' | 'none'): void;
  stop(): void;
  setVolume(volume: number): void;
  getVolume(): number;
}

export interface IRadarService {
  init(map: any): void;
  setOverlayType(type: 'radar' | 'satellite'): void;
  setPlaying(playing: boolean): void;
  setOpacity(opacity: number): void;
  nextFrame(): void;
  prevFrame(): void;
  destroy(): void;
}

export interface IEntitlementService {
  readonly tier: 'free' | 'pro' | 'trial';
  readonly trialEndsAt: number | null;
  checkLimit(feature: 'places' | 'alerts', currentCount: number): boolean;
  upgrade(tier: 'pro' | 'team'): Promise<void>;
}

// Application configuration
export interface AppConfig {
  mapContainerId: string;
  particleCanvasId: string;
  enableParticles: boolean;
  enableAudio: boolean;
  enableRadar: boolean;
  debug: boolean;
}

const DEFAULT_CONFIG: AppConfig = {
  mapContainerId: 'mapContainer',
  particleCanvasId: 'weatherCanvas',
  enableParticles: true,
  enableAudio: true,
  enableRadar: true,
  debug: false,
};

// Service Registration Token
type ServiceFactory<T> = () => T | Promise<T>;

interface ServiceRegistration<T> {
  factory: ServiceFactory<T>;
  instance: T | null;
  initialized: boolean;
  initPromise: Promise<void> | null;
  dependencies: string[];
  optional: boolean;
}

// Main Application Class
export class Application {
  #config: AppConfig;
  #services = new Map<string, ServiceRegistration<any>>();
  #initialized = false;
  #initPromise: Promise<void> | null = null;
  #currentLocation: Location | null = null;
  #currentWeather: WeatherData | null = null;
  #cleanupFunctions: (() => void)[] = [];
  #initOrder: string[] = [];

  constructor(config: Partial<AppConfig> = {}) {
    this.#config = { ...DEFAULT_CONFIG, ...config };
    eventBus.setDebug(this.#config.debug);
  }

  /** Register a service with optional dependencies */
  registerService<T>(
    name: string, 
    factory: ServiceFactory<T>, 
    options: { dependencies?: string[]; optional?: boolean } = {}
  ): void {
    if (this.#services.has(name)) {
      console.warn(`[Application] Service "${name}" already registered, overriding`);
    }
    this.#services.set(name, {
      factory,
      instance: null,
      initialized: false,
      initPromise: null,
      dependencies: options.dependencies ?? [],
      optional: options.optional ?? false,
    });
  }

  /** Get a service instance (initializes if needed) */
  getService<T>(name: string): T | null {
    const reg = this.#services.get(name);
    if (!reg) return null;
    if (!reg.instance) {
      console.warn(`[Application] Service "${name}" not initialized yet`);
    }
    return reg.instance as T | null;
  }

  /** Initialize all services in dependency order */
  async init(): Promise<void> {
    if (this.#initialized) return;
    if (this.#initPromise) return this.#initPromise;

    this.#initPromise = this.#doInit();
    return this.#initPromise;
  }

  async #doInit(): Promise<void> {
    try {
      eventBus.emit('app:init:start', {});

      // Topological sort based on dependencies
      this.#initOrder = this.#topologicalSort();
      
      for (const name of this.#initOrder) {
        await this.#initService(name);
      }

      // Initialize services that need app context
      await this.#initMap();
      await this.#initRadar();
      await this.#initParticles();
      await this.#initAudio();

      // Load initial location
      await this.#loadInitialLocation();

      // Setup global event handlers
      this.#setupGlobalHandlers();

      this.#initialized = true;
      eventBus.emit('app:init:complete', {});

      if (this.#config.debug) {
        console.log('[Application] Initialization complete', { services: Array.from(this.#services.keys()) });
      }
    } catch (error) {
      eventBus.emit('app:init:error', { error });
      console.error('[Application] Initialization failed:', error);
      throw error;
    }
  }

  #topologicalSort(): string[] {
    const visited = new Set<string>();
    const temp = new Set<string>();
    const order: string[] = [];

    const visit = (name: string) => {
      if (temp.has(name)) throw new Error(`Circular dependency detected involving "${name}"`);
      if (visited.has(name)) return;
      
      temp.add(name);
      const reg = this.#services.get(name);
      if (reg) {
        for (const dep of reg.dependencies) visit(dep);
      }
      temp.delete(name);
      visited.add(name);
      order.push(name);
    };

    for (const name of this.#services.keys()) visit(name);
    return order;
  }

  async #initService(name: string): Promise<void> {
    const reg = this.#services.get(name);
    if (!reg || reg.initialized) return;

    // Initialize dependencies first
    for (const dep of reg.dependencies) {
      await this.#initService(dep);
    }

    if (reg.initPromise) return reg.initPromise;

    reg.initPromise = (async () => {
      try {
        if (this.#config.debug) console.log(`[Application] Initializing ${name}...`);
        const instance = await reg.factory();
        reg.instance = instance;
        reg.initialized = true;
        
        // Call service init method if it exists and needs app context
        if (instance && typeof instance.init === 'function' && name !== 'map') {
          await instance.init();
        }

        if (this.#config.debug) console.log(`[Application] ${name} ready`);
      } catch (error) {
        reg.initialized = false;
        reg.instance = null;
        if (reg.optional) {
          console.warn(`[Application] Optional service "${name}" failed:`, error);
        } else {
          throw error;
        }
      }
    })();

    return reg.initPromise;
  }

  async #initMap(): Promise<void> {
    const map = this.getService<IMapService>('map');
    if (!map) throw new Error('MapService not registered');
    await map.init(this.#config.mapContainerId);

    this.#cleanupFunctions.push(
      map.onClick((coord: Location) => this.handleMapClick(coord.lat, coord.lng))
    );
  }

  async #initRadar(): Promise<void> {
    const radar = this.getService<IRadarService>('radar');
    const map = this.getService<IMapService>('map');
    if (radar && map) {
      const mapInstance = map.getMapInstance?.();
      if (mapInstance) radar.init(mapInstance);
    }
  }

  async #initParticles(): Promise<void> {
    const particles = this.getService<IParticleService>('particles');
    if (!particles) return;
    const canvas = document.getElementById(this.#config.particleCanvasId) as HTMLCanvasElement;
    if (canvas) particles.init(canvas);
  }

  async #initAudio(): Promise<void> {
    const audio = this.getService<IAudioService>('audio');
    if (audio) audio.init();
  }

  async #loadInitialLocation(): Promise<void> {
    // Priority: URL params > saved default > geolocation > fallback
    const urlParams = new URLSearchParams(window.location.search);
    const latParam = urlParams.get('lat');
    const lngParam = urlParams.get('lng');
    const nameParam = urlParams.get('name');

    if (latParam && lngParam) {
      await this.selectLocation(
        parseFloat(latParam), 
        parseFloat(lngParam), 
        nameParam || `Lat: ${latParam}, Lng: ${lngParam}`
      );
      return;
    }

    const auth = this.getService<IAuthService>('auth');
    if (auth?.currentUser?.preferences?.defaultLocation) {
      const loc = auth.currentUser.preferences.defaultLocation;
      await this.selectLocation(loc.lat, loc.lng, loc.name);
      return;
    }

    // Try geolocation
    if ('geolocation' in navigator) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => 
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 })
        );
        await this.selectLocation(
          pos.coords.latitude, 
          pos.coords.longitude, 
          'Current Location'
        );
        return;
      } catch { /* fall through */ }
    }

    // Fallback to default
    const { DEFAULT_LOCATION } = await import('./Constants.ts');
    await this.selectLocation(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng, DEFAULT_LOCATION.name);
  }

  #setupGlobalHandlers(): void {
    // Visibility change
    this.#cleanupFunctions.push(
      () => document.removeEventListener('visibilitychange', this.#onVisibilityChange)
    );
    document.addEventListener('visibilitychange', this.#onVisibilityChange);

    // Keyboard shortcuts
    this.#cleanupFunctions.push(
      () => document.removeEventListener('keydown', this.#onKeyDown)
    );
    document.addEventListener('keydown', this.#onKeyDown);
  }

  #onVisibilityChange = (): void => {
    if (!document.hidden) eventBus.emit('app:visible', {});
  };

  #onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') eventBus.emit('ui:escape', {});
    // Ctrl/Cmd + K for search
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      eventBus.emit('ui:search:open', {});
    }
  };

  #applyPreferences(prefs: UserPreferences): void {
    eventBus.emit('theme:change', prefs.theme);
    eventBus.emit('units:change', prefs.units === 'fahrenheit' ? 'imperial' : 'metric');
    eventBus.emit('language:change', prefs.language);

    const map = this.getService<IMapService>('map');
    if (map) {
      const styleMap: Record<string, MapMode> = {
        standard: 'street',
        satellite: 'satellite',
        dark: 'dark',
      };
      if (styleMap[prefs.mapStyle]) map.setStyle(styleMap[prefs.mapStyle]);
    }
  }

  // Public API

  async selectLocation(lat: number, lng: number, name: string): Promise<void> {
    this.#currentLocation = { lat, lng, name };
    
    const map = this.getService<IMapService>('map');
    map?.setCenter(lat, lng);

    await this.refreshWeather();
    this.#updateURL(lat, lng, name);
    eventBus.emit('location:change', this.#currentLocation);
  }

  async refreshWeather(): Promise<void> {
    if (!this.#currentLocation) return;

    const weather = this.getService<IWeatherService>('weather');
    if (!weather) return;

    const ui = this.getService<IUIService>('ui');
    ui?.showLoading('Loading weather...');

    try {
      const data = await weather.getForecast(this.#currentLocation.lat, this.#currentLocation.lng);
      this.#currentWeather = data;
      eventBus.emit('weather:update', data);
    } catch (error) {
      console.error('Weather fetch failed:', error);
      ui?.showError('Failed to load weather. Showing cached data.');
      
      const cached = weather.getCachedForecast(this.#currentLocation.lat, this.#currentLocation.lng);
      if (cached) {
        this.#currentWeather = cached;
        eventBus.emit('weather:update', cached);
      }
    } finally {
      ui?.hideLoading();
    }
  }

  async handleMapClick(lat: number, lng: number): Promise<void> {
    const geocode = this.getService<IGeocodeService>('geocode');
    let name = `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`;
    
    if (geocode) {
      const location = await geocode.reverseGeocode(lat, lng);
      if (location) name = location.name;
    }

    await this.selectLocation(lat, lng, name);
  }

  async addBookmark(label?: string): Promise<void> {
    if (!this.#currentLocation) return;
    const bookmarks = this.getService<IBookmarkService>('bookmarks');
    if (!bookmarks) return;

    await bookmarks.add({
      lat: this.#currentLocation.lat,
      lng: this.#currentLocation.lng,
      name: this.#currentLocation.name,
      label,
      order: Date.now(),
    });
  }

  getCurrentLocation(): Location | null { return this.#currentLocation; }
  getCurrentWeather(): WeatherData | null { return this.#currentWeather; }

  #updateURL(lat: number, lng: number, name: string): void {
    const url = new URL(window.location.href);
    url.searchParams.set('lat', lat.toString());
    url.searchParams.set('lng', lng.toString());
    url.searchParams.set('name', name);
    window.history.replaceState({}, '', url);
  }

  destroy(): void {
    for (const cleanup of this.#cleanupFunctions) {
      try { cleanup(); } catch (err) { console.error('[Application] Cleanup error:', err); }
    }
    this.#cleanupFunctions = [];

    // Destroy in reverse init order
    for (const name of [...this.#initOrder].reverse()) {
      const reg = this.#services.get(name);
      if (reg?.instance?.destroy) {
        try { reg.instance.destroy(); } 
        catch (err) { console.error(`[Application] Error destroying ${name}:`, err); }
      }
    }

    this.#services.clear();
    this.#initialized = false;
    this.#initPromise = null;
    eventBus.emit('app:destroy', {});
  }

  get isInitialized(): boolean { return this.#initialized; }
  get events() { return eventBus; }
}

// Global instance
export const app = new Application();
export default app;
