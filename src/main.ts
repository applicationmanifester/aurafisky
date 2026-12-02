// src/main.ts
// New modular application entry point
// Replaces the monolithic app.js with clean architecture

import { app } from './core/Application.ts';
import { MapService } from './services/MapService.ts';
import { WeatherService } from './services/WeatherService.ts';
import { GeocodeService } from './services/GeocodeService.ts';
import { AuthService } from './services/AuthService.ts';
import { SyncService } from './services/SyncService.ts';
import { BookmarkService } from './services/BookmarkService.ts';
import { AlertService } from './services/AlertService.ts';
import { UIService } from './services/UIService.ts';
import { ParticleService } from './services/ParticleService.ts';
import { AudioService } from './services/AudioService.ts';
import { RadarService } from './services/RadarService.ts';
import { EntitlementService } from './services/EntitlementService.ts';
import { eventBus } from './core/EventBus.ts';
import { log } from './utils/logger.ts';
import './input.css';

// Create service instances
const mapService = new MapService();
const weatherService = new WeatherService();
const geocodeService = new GeocodeService();
const authService = new AuthService();
const syncService = new SyncService();
const bookmarkService = new BookmarkService();
const alertService = new AlertService();
const uiService = new UIService();
const particleService = new ParticleService();
const audioService = new AudioService();
const radarService = new RadarService();
const entitlementService = new EntitlementService();

// Register services with application (with dependency declarations)
app.registerService('auth', () => authService, { optional: false });
app.registerService('sync', () => syncService, { dependencies: ['auth'] });
app.registerService('map', () => mapService, { optional: false });
app.registerService('weather', () => weatherService, { dependencies: ['sync'] });
app.registerService('geocode', () => geocodeService, { optional: false });
app.registerService('bookmarks', () => bookmarkService, { dependencies: ['auth', 'sync'] });
app.registerService('alerts', () => alertService, { dependencies: ['auth', 'sync', 'weather'] });
app.registerService('ui', () => uiService, { optional: false });
app.registerService('particles', () => particleService, { optional: true });
app.registerService('audio', () => audioService, { optional: true });
app.registerService('radar', () => radarService, { dependencies: ['map'], optional: true });
app.registerService('entitlement', () => entitlementService, { dependencies: ['auth'] });

// Global error handler
eventBus.on('error:occur', ({ error }) => {
  log('Global error:', error);
  uiService.showError(error.message);
});

// Weather updates trigger alert checks
eventBus.on('weather:update', (data: any) => {
  alertService.checkWeather(data);
});

// Weather updates trigger particle effects
eventBus.on('weather:update', (data: any) => {
  if (data.current) {
    particleService.updateWeather(data.current.weathercode, 0.5);
  }
});

// Weather updates trigger audio
eventBus.on('weather:update', (data: any) => {
  if (data.current) {
    const code = data.current.weathercode;
    if (code >= 95) audioService.play('thunder');
    else if (code >= 85 || (code >= 71 && code <= 77)) audioService.play('wind');
    else if (code >= 51 && code <= 67) audioService.play('rain');
    else if (code >= 80 && code <= 82) audioService.play('rain');
    else if (code === 45 || code === 48) audioService.play('wind');
    else if (code === 0) audioService.play('birds'); // Clear day
  }
});

// Initialize radar with map when ready
eventBus.on('map:ready', ({ map }) => {
  radarService.init(map);
});

// Initialize audio on user interaction
eventBus.on('app:init:complete', () => {
  audioService.init();
});

// Initialize application
async function bootstrap() {
  try {
    log('Starting Aurafisky (modular architecture)...');
    uiService.showLoading('Initializing...');
    
    await app.init();
    
    uiService.hideLoading();
    log('Aurafisky started successfully');
    
    // Show welcome toast
    uiService.showToast({
      id: 'welcome',
      message: 'Welcome to Aurafisky! Click anywhere on the map or search for a city.',
      type: 'info',
      duration: 5000,
    });
  } catch (error) {
    log('Bootstrap failed:', error);
    uiService.hideLoading();
    uiService.showError(
      'Failed to initialize application. Please refresh the page.',
      () => window.location.reload()
    );
  }
}

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}

// Export for debugging
(window as any).aurafisky = {
  app,
  services: {
    map: mapService,
    weather: weatherService,
    geocode: geocodeService,
    auth: authService,
    sync: syncService,
    bookmarks: bookmarkService,
    alerts: alertService,
    ui: uiService,
    particles: particleService,
    audio: audioService,
    radar: radarService,
    entitlement: entitlementService,
  },
  eventBus,
};

export { app };
