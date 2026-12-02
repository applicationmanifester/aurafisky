// src/services/MapService.ts - Main coordinator for map functionality
// Composed from focused classes: MapController, BasemapManager, MarkerManager, ViewportTracker

import { eventBus } from '../core/EventBus.ts';
import type { IMapService, MapMode, Location, MarkerOptions, ServiceStatus } from '../core/Application.ts';
import { MapController } from './map/MapController.ts';
import { BasemapManager } from './map/BasemapManager.ts';
import { MarkerManager } from './map/MarkerManager.ts';
import { ViewportTracker } from './map/ViewportTracker.ts';

export class MapService implements IMapService {
  #controller: MapController;
  #basemaps: BasemapManager;
  #markers: MarkerManager;
  #viewport: ViewportTracker;
  #status: ServiceStatus = { status: 'idle' };
  #clickHandler: ((coord: Location) => void) | null = null;
  #isDestroyed = false;

  get status(): ServiceStatus { return this.#status; }
  get map() { return this.#controller.map; }
  get view() { return this.#controller.view; }

  constructor() {
    this.#controller = new MapController();
    this.#basemaps = new BasemapManager(this.#controller);
    this.#markers = new MarkerManager(this.#controller);
    this.#viewport = new ViewportTracker(this.#controller);
  }

  async init(containerId: string): Promise<void> {
    this.#status = { status: 'loading' };
    
    try {
      const container = document.getElementById(containerId);
      if (!container) throw new Error(`Map container #${containerId} not found`);

      // Initialize in order
      await this.#controller.init(containerId);
      await this.#basemaps.init();
      this.#markers.init();
      this.#viewport.init();

      // Load initial basemap
      await this.#basemaps.loadCurrentStyle();

      this.#status = { status: 'success', lastUpdated: Date.now() };
      eventBus.emit('map:ready', { map: this.#controller.map });
    } catch (error) {
      this.#status = { status: 'error', error: error as Error };
      throw error;
    }
  }

  getMapInstance(): any { return this.#controller.map; }

  setCenter(lat: number, lng: number): void { this.#controller.setCenter(lat, lng); }
  setZoom(zoom: number): void { this.#controller.setZoom(zoom); }
  setStyle(style: MapMode): void { this.#basemaps.setStyle(style); }
  getCenter(): Location | null { return this.#controller.getCenter(); }
  getZoom(): number { return this.#controller.getZoom(); }

  onClick(callback: (coord: Location) => void): () => void {
    this.#clickHandler = callback;
    return () => { this.#clickHandler = null; };
  }

  addMarker(location: Location, options?: MarkerOptions): void {
    this.#markers.add(location, options);
  }
  removeMarker(id: string): void { this.#markers.remove(id); }
  clearMarkers(): void { this.#markers.clear(); }

  setOpacity(opacity: number): void { this.#basemaps.setOpacity(opacity); }
  showTerrain(show: boolean): void { this.#basemaps.showTerrain(show); }
  showLabels(show: boolean): void { this.#basemaps.showLabels(show); }

  // Additional methods for bookmarks
  addBookmark(bookmark: Location & { id: string; label?: string; isHome?: boolean }): void {
    this.#markers.addBookmark(bookmark);
  }

  removeBookmark(id: string): void {
    this.#markers.removeBookmark(id);
  }

  clearBookmarks(): void {
    this.#markers.clearBookmarks();
  }

  setHomeMarker(location: Location | null): void {
    this.#markers.setHomeMarker(location);
  }

  showMarker(show: boolean): void {
    this.#markers.showMarker(show);
  }

  destroy(): void {
    if (this.#isDestroyed) return;
    this.#isDestroyed = true;

    this.#viewport.destroy();
    this.#markers.destroy();
    this.#basemaps.destroy();
    this.#controller.destroy();
  }
}

export const mapService = new MapService();
export default mapService;
