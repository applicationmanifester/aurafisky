// src/main.new.ts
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
import { eventBus } from './core/EventBus.ts';
import { log } from './utils/logger.ts';
import './input.css';

// Initialize all services
const mapService = new MapService();
const weatherService = new WeatherService();
const geocodeService = new GeocodeService();
const authService = new AuthService();
const syncService = new SyncService();
const bookmarkService = new BookmarkService();
const alertService = new AlertService();
const uiService = new UIService();
const particleService = new ParticleService();

// Register services with application
app.registerService('map', mapService);
app.registerService('weather', weatherService);
app.registerService('geocode', geocodeService);
app.registerService('auth', authService);
app.registerService('sync', syncService);
app.registerService('bookmarks', bookmarkService);
app.registerService('alerts', alertService);
app.registerService('ui', uiService);
app.registerService('particles', particleService);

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
  },
  eventBus,
};

export { app };
