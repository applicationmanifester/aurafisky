// src/core/Types.ts
// Centralized type definitions for the application

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Location extends Coordinates {
  name: string;
  country?: string;
  admin1?: string;
  timezone?: string;
}

export interface WeatherData {
  current: CurrentWeather;
  hourly: HourlyWeather;
  daily: DailyWeather;
  timezone: string;
  timezone_abbreviation: string;
  elevation: number;
}

export interface CurrentWeather {
  temperature: number;
  windspeed: number;
  winddirection: number;
  weathercode: number;
  is_day: number;
  time: string;
  relativehumidity?: number;
  surfacepressure?: number;
  precipitation?: number;
  cloudcover?: number;
  visibility?: number;
  uvindex?: number;
}

export interface HourlyWeather {
  time: string[];
  temperature_2m: number[];
  relativehumidity_2m: number[];
  precipitation_probability: number[];
  precipitation: number[];
  weathercode: number[];
  windspeed_10m: number[];
  winddirection_10m: number[];
  cloudcover: number[];
  visibility: number[];
  uvindex: number[];
  surfacepressure: number[];
  windspeed_80m?: number[];
  winddirection_80m?: number[];
}

export interface DailyWeather {
  time: string[];
  weathercode: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_sum: number[];
  precipitation_probability_max: number[];
  windspeed_10m_max: number[];
  winddirection_10m_dominant: number[];
  uvindex_max: number[];
  sunrise: string[];
  sunset: string[];
}

export interface AirQualityData {
  hourly: {
    time: string[];
    european_aqi: number[];
    us_aqi: number[];
    pm10: number[];
    pm2_5: number[];
    carbon_monoxide: number[];
    nitrogen_dioxide: number[];
    sulphur_dioxide: number[];
    ozone: number[];
    dust: number[];
    uvindex: number[];
    uvindex_clear_sky: number[];
  };
}

export interface Bookmark {
  id: string;
  name: string;
  lat: number;
  lng: number;
  label?: string;
  order: number;
  createdAt: number;
}

export interface AlertRule {
  id: string;
  placeId: string;
  type: 'temperature' | 'precipitation' | 'wind' | 'aqi' | 'weathercode';
  condition: 'above' | 'below' | 'equals';
  value: number;
  enabled: boolean;
  createdAt: number;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  placeId: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  acknowledged: boolean;
  createdAt: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  tier: 'free' | 'pro' | 'team';
  createdAt: number;
  updatedAt: number;
  preferences: UserPreferences;
}

export interface UserPreferences {
  units: 'celsius' | 'fahrenheit';
  theme: 'light' | 'dark' | 'auto';
  defaultLocation?: Coordinates & { name: string };
  notifications: {
    dailyBriefing: boolean;
    severeWeather: boolean;
    thresholdAlerts: boolean;
  };
  mapStyle: 'standard' | 'satellite' | 'dark';
  language: string;
}

export interface Entitlement {
  tier: 'free' | 'pro' | 'trial';
  trialEndsAt?: number;
  subscriptionId?: string;
}

export interface SearchResult {
  id: string;
  name: string;
  lat: number;
  lng: number;
  country: string;
  admin1?: string;
  type: 'city' | 'poi' | 'address';
}

export interface Toast {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  duration?: number;
}

export interface MapStyle {
  id: string;
  name: string;
  icon: string;
  hasElevation: boolean;
  hasReferenceLabels: boolean;
  shortName: string;
}

export interface RadarFrame {
  timestamp: number;
  url: string;
  bounds: [[number, number], [number, number]];
}

export interface ServiceStatus {
  status: 'idle' | 'loading' | 'success' | 'error';
  error?: Error;
  lastUpdated?: number;
}

export type SyncStatus = 'offline' | 'syncing' | 'synced' | 'error';

export type MapMode = 
  | 'street'
  | 'dark'
  | 'satellite'
  | 'hybrid'
  | 'terrain'
  | 'hillshade'
  | 'opentopo'
  | 'ocean'
  | 'natgeo'
  | 'gray'
  | 'darkgray'
  | 'hillshadedark'
  | 'transport';

export type WeatherCode = number;

export type UnitSystem = 'metric' | 'imperial';

export type Theme = 'light' | 'dark' | 'auto';

// Event types for pub/sub

export interface AppEvents {
  'weather:update': WeatherData;
  'location:change': Location;
  'map:style-change': MapMode;
  'map:click': Coordinates;
  'bookmark:add': Bookmark;
  'bookmark:remove': string;
  'bookmark:reorder': Bookmark[];
  'alert:trigger': AlertEvent;
  'auth:change': UserProfile | null;
  'sync:status': SyncStatus;
  'theme:change': Theme;
  'units:change': UnitSystem;
  'language:change': string;
  'radar:toggle': boolean;
  'particles:toggle': string;
  'toast:show': Toast;
  'error:occur': Error;
}
