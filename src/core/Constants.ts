// src/core/Constants.ts
// Centralized constants to replace magic numbers throughout the codebase

export const DRAG_SLOP_PX = 8;
export const MAP_CLICK_DEBOUNCE_MS = 300;
export const LOADING_WATCHDOG_MS = 2800;
export const BASEMAP_LOAD_RETRY_ATTEMPTS = 4;
export const BASEMAP_LOAD_RETRY_BASE_DELAY_MS = 1000;
export const SESSION_DAYS = 30;
export const FREE_PLACES_LIMIT = 3;
export const FREE_ALERTS_LIMIT = 3;
export const TIMELINE_THROTTLE_MS = 16;
export const RADAR_ANIMATION_INTERVAL_MS = 500;
export const TOAST_DURATION_MS = 3000;
export const GEOCODE_CACHE_MAX_ENTRIES = 100;
export const FORECAST_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export const MAP_MODES = [
  'street',
  'dark',
  'satellite',
  'hybrid',
  'terrain',
  'hillshade',
  'opentopo',
  'ocean',
  'natgeo',
  'gray',
  'darkgray',
  'hillshadedark',
  'transport',
] as const;

export type MapMode = typeof MAP_MODES[number];

export const SYNC_STATUS = {
  OFFLINE: 'offline',
  SYNCING: 'syncing',
  SYNCED: 'synced',
  ERROR: 'error',
} as const;

export type SyncStatus = typeof SYNC_STATUS[keyof typeof SYNC_STATUS];

export const WMO_CODES = {
  CLEAR: 0,
  MAINLY_CLEAR: 1,
  PARTLY_CLOUDY: 2,
  OVERCAST: 3,
  FOG: 45,
  DEPOSITING_RIME_FOG: 48,
  LIGHT_DRIZZLE: 51,
  MODERATE_DRIZZLE: 53,
  DENSE_DRIZZLE: 55,
  LIGHT_FREEZING_DRIZZLE: 56,
  DENSE_FREEZING_DRIZZLE: 57,
  SLIGHT_RAIN: 61,
  MODERATE_RAIN: 63,
  HEAVY_RAIN: 65,
  LIGHT_FREEZING_RAIN: 66,
  HEAVY_FREEZING_RAIN: 67,
  SLIGHT_SNOW: 71,
  MODERATE_SNOW: 73,
  HEAVY_SNOW: 75,
  SNOW_GRAINS: 77,
  SLIGHT_RAIN_SHOWERS: 80,
  MODERATE_RAIN_SHOWERS: 81,
  VIOLENT_RAIN_SHOWERS: 82,
  SLIGHT_SNOW_SHOWERS: 85,
  HEAVY_SNOW_SHOWERS: 86,
  THUNDERSTORM: 95,
  THUNDERSTORM_HAIL: 96,
  HEAVY_THUNDERSTORM_HAIL: 99,
} as const;

export const DEFAULT_LOCATION = {
  lat: 12.9716,
  lng: 77.5946,
  name: 'Bengaluru, Karnataka, India',
};

export const STORAGE_KEYS = {
  AUTH_STORE: 'aurafisky_auth',
  PROFILE_PREFIX: 'profile_',
  PLACES_PREFIX: 'places_',
  ALERTS_PREFIX: 'alerts_',
  ALERT_EVENTS_PREFIX: 'alertEvents_',
  SESSION: 'session',
  MAP_STYLE: 'aurafisky_map_style',
  MAP_OPACITY: 'aurafisky_map_opacity',
  PLACE_LABELS: 'aurafisky_place_labels',
  TERRAIN_OVERLAY: 'aurafisky_terrain_overlay',
  SHOW_BOOKMARKS_MAP: 'aurafisky_show_bookmarks_map',
  SHOW_MAP_LEGEND: 'aurafisky_show_map_legend',
  SHOW_TIMELINE_BAR: 'aurafisky_show_timeline_bar',
  WALLPAPER_PRESET: 'aurafisky_wallpaper_preset',
  TIMELINE_24H: 'aurafisky_timeline_24h',
  TERMS_ACCEPTED: 'aurafisky_terms_accepted',
  SEARCH_HISTORY: 'weathermap_search_history',
} as const;

export const API_ENDPOINTS = {
  OPEN_METEO_FORECAST: 'https://api.open-meteo.com/v1/forecast',
  OPEN_METEO_AIR_QUALITY: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  OPEN_METEO_GEOCODING: 'https://geocoding-api.open-meteo.com/v1/search',
  RAINVIEWER_API: 'https://api.rainviewer.com/public/weather-maps.json',
  NOMINATIM_REVERSE: 'https://nominatim.openstreetmap.org/reverse',
} as const;

export const TILE_URLS = {
  OSM: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  ESRI_IMAGERY: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ESRI_REFERENCE: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  ESRI_TOPO: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
  ESRI_HILLSHADE: 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',
  ESRI_HILLSHADE_DARK: 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}',
  ESRI_OCEAN: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
  ESRI_OCEAN_REF: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}',
  ESRI_NATGEO: 'https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}',
  ESRI_LIGHT_GRAY_BASE: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  ESRI_LIGHT_GRAY_REF: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  ESRI_DARK_GRAY_BASE: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  ESRI_DARK_GRAY_REF: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  ESRI_TRANSPORT: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
  OPENTOPO: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
} as const;

// Theme color gradients for weather conditions
export const WEATHER_GRADIENTS = {
  thunderstorm: ['#312e81', '#0f172a'],
  snow: ['#e2e8f0', '#94a3b8'],
  rain: ['#1e3a8a', '#0f172a'],
  drizzle: ['#1e3a8a', '#0f172a'],
  fog: ['#64748b', '#334155'],
  clear_day: ['#fef3c7', '#fde68a'],
  clear_night: ['#1e3a8a', '#0f172a'],
  clouds: ['#64748b', '#334155'],
  default: ['#3b82f6', '#1e40af'],
} as const;
