// src/services/map/MapController.ts
// Core OpenLayers map controller - handles map instance, view, and basic interactions

import { eventBus } from '../../core/EventBus.ts';
import type { Location, MapMode, ServiceStatus } from '../../core/Application.ts';
import type { Coordinates } from '../../core/Types.ts';
import { DEFAULT_LOCATION } from '../../core/Constants.ts';

import Map from 'ol/Map.js';
import View from 'ol/View.js';
import LayerGroup from 'ol/layer/Group.js';
import { fromLonLat, toLonLat } from 'ol/proj.js';
import { defaults as defaultInteractions } from 'ol/interaction/defaults.js';
import DragRotate from 'ol/interaction/DragRotate.js';
import { altKeyOnly } from 'ol/events/condition.js';

interface MapClickHandler {
  (coord: Location): void;
}

export class MapController {
  #map: Map | null = null;
  #view: View | null = null;
  #baseLayerGroup: LayerGroup | null = null;
  #status: ServiceStatus = { status: 'idle' };
  #clickHandler: MapClickHandler | null = null;
  #mapClickDebounce = false;
  #mapWasDragged = false;
  #touchStartPos: { x: number; y: number } | null = null;
  #mapResizeObserver: ResizeObserver | null = null;
  #isDestroyed = false;

  get status(): ServiceStatus { return this.#status; }
  get map(): Map | null { return this.#map; }
  get view(): View | null { return this.#view; }

  async init(containerId: string): Promise<void> {
    this.#status = { status: 'loading' };

    try {
      const container = document.getElementById(containerId);
      if (!container) {
        throw new Error(`Map container #${containerId} not found`);
      }

      // Create view
      this.#view = new View({
        center: fromLonLat([DEFAULT_LOCATION.lng, DEFAULT_LOCATION.lat]),
        zoom: 10,
        constrainRotation: 16,
        maxZoom: 19,
        minZoom: 1,
      });

      // Create base layer group
      this.#baseLayerGroup = new LayerGroup({ layers: [] });

      // Create map
      this.#map = new Map({
        target: containerId,
        view: this.#view,
        layers: [this.#baseLayerGroup],
        interactions: defaultInteractions({
          altShiftDragRotate: false,
          dragRotate: false,
        }).extend([
          new DragRotate({ condition: altKeyOnly }),
        ]),
        controls: [],
        keyboardEventTarget: document,
      });

      // Setup event handlers
      this.#setupMapEvents();

      this.#status = { status: 'success', lastUpdated: Date.now() };
      eventBus.emit('map:ready', { map: this.#map });
    } catch (error) {
      this.#status = { status: 'error', error: error as Error };
      throw error;
    }
  }

  setBaseLayerGroup(group: LayerGroup): void {
    if (!this.#map) return;
    if (this.#baseLayerGroup) {
      this.#map.removeLayer(this.#baseLayerGroup);
    }
    this.#baseLayerGroup = group;
    this.#map.getLayers().insertAt(0, group);
  }

  setCenter(lat: number, lng: number): void {
    this.#view?.animate({
      center: fromLonLat([lng, lat]),
      duration: 500,
    });
  }

  setZoom(zoom: number): void {
    this.#view?.animate({ zoom, duration: 300 });
  }

  getCenter(): Location | null {
    if (!this.#view) return null;
    const [lng, lat] = toLonLat(this.#view.getCenter()!);
    return { lat, lng, name: '' };
  }

  getZoom(): number {
    return this.#view?.getZoom() ?? 0;
  }

  onClick(callback: MapClickHandler): () => void {
    this.#clickHandler = callback;
    return () => { this.#clickHandler = null; };
  }

  #setupMapEvents(): void {
    if (!this.#map) return;

    // Click handling with debounce to distinguish from drag
    this.#map.on('click', (evt) => {
      if (this.#mapClickDebounce || this.#mapWasDragged) {
        this.#mapWasDragged = false;
        return;
      }
      const coord = toLonLat(evt.coordinate);
      this.#clickHandler?.({ lat: coord[1], lng: coord[0], name: '' });
    });

    // Touch handling for drag detection
    this.#map.getViewport().addEventListener('touchstart', (e: TouchEvent) => {
      if (e.touches.length === 1) {
        this.#touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    }, { passive: true });

    this.#map.getViewport().addEventListener('touchmove', (e: TouchEvent) => {
      if (this.#touchStartPos && e.touches.length === 1) {
        const dx = e.touches[0].clientX - this.#touchStartPos.x;
        const dy = e.touches[0].clientY - this.#touchStartPos.y;
        if (Math.hypot(dx, dy) > 8) { // DRAG_SLOP_PX
          this.#mapWasDragged = true;
        }
      }
    }, { passive: true });

    this.#map.getViewport().addEventListener('touchend', () => {
      this.#touchStartPos = null;
    }, { passive: true });

    // Drag detection for mouse
    this.#map.on('pointerdrag', () => { this.#mapWasDragged = true; });
    this.#map.on('pointerup', () => { this.#mapWasDragged = false; });

    // Resize observer for container size changes
    this.#mapResizeObserver = new ResizeObserver(() => {
      this.#map?.updateSize();
    });
    this.#mapResizeObserver.observe(this.#map.getTargetElement());
  }

  destroy(): void {
    if (this.#isDestroyed) return;
    this.#isDestroyed = true;

    if (this.#mapResizeObserver) {
      this.#mapResizeObserver.disconnect();
      this.#mapResizeObserver = null;
    }

    if (this.#map) {
      this.#map.setTarget(null);
      this.#map.dispose();
      this.#map = null;
    }
    this.#view = null;
    this.#baseLayerGroup = null;
  }
}
