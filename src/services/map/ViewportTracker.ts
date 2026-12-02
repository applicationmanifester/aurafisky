// src/services/map/ViewportTracker.ts
// Viewport tracking - monitors map viewport changes and emits events

import { eventBus } from '../../core/EventBus.ts';
import type { ServiceStatus, Coordinates } from '../../core/Application.ts';
import { MapController } from './MapController.ts';

import { fromLonLat, toLonLat } from 'ol/proj.js';
import { getWidth } from 'ol/extent.js';


export class ViewportTracker {
  #controller: MapController;
  #status: ServiceStatus = { status: 'idle' };
  #isTracking = false;
  #lastCenter: Coordinates | null = null;
  #lastZoom: number | null = null;
  #lastResolution: number | null = null;
  #throttleTimer: ReturnType<typeof setTimeout> | null = null;
  #THROTTLE_MS = 16; // ~60fps

  constructor(controller: MapController) {
    this.#controller = controller;
  }

  get status(): ServiceStatus { return this.#status; }

  init(): void {
    const view = this.#controller.view;
    if (!view) return;

    // Track center changes
    view.on('change:center', this.#onViewportChange);
    // Track zoom/resolution changes
    view.on('change:resolution', this.#onViewportChange);
    // Track rotation
    view.on('change:rotation', this.#onViewportChange);
    
    this.#isTracking = true;
    this.#status = { status: 'success', lastUpdated: Date.now() };
  }

  #onViewportChange = (): void => {
    if (!this.#isTracking) return;
    
    if (this.#throttleTimer) return;
    
    this.#throttleTimer = setTimeout(() => {
      this.#throttleTimer = null;
      this.#emitViewport();
    }, this.#THROTTLE_MS);
  };

  #emitViewport(): void {
    const view = this.#controller.view;
    if (!view) return;

    const center = view.getCenter();
    const zoom = view.getZoom();
    const resolution = view.getResolution();
    const rotation = view.getRotation();

    if (!center) return;

    const [lng, lat] = toLonLat(center);
    const coords: Coordinates = { lat, lng };

    // Only emit if changed significantly
    const centerChanged = !this.#lastCenter || 
      Math.abs(this.#lastCenter.lat - lat) > 0.0001 ||
      Math.abs(this.#lastCenter.lng - lng) > 0.0001;
    const zoomChanged = this.#lastZoom !== zoom;

    if (centerChanged || zoomChanged) {
      eventBus.emit('map:viewport-change', {
        center: coords,
        zoom,
        resolution,
        rotation,
        extent: view.calculateExtent(this.#controller.map?.getSize()),
      });

      this.#lastCenter = coords;
      this.#lastZoom = zoom ?? null;
      this.#lastResolution = resolution ?? null;
    }
  };

  getCurrentViewport(): { center: Coordinates; zoom: number; resolution: number; rotation: number } | null {
    const view = this.#controller.view;
    if (!view) return null;

    const center = view.getCenter();
    if (!center) return null;

    const [lng, lat] = toLonLat(center);
    return {
      center: { lat, lng },
      zoom: view.getZoom() ?? 0,
      resolution: view.getResolution() ?? 0,
      rotation: view.getRotation() ?? 0,
    };
  }

  setThrottle(ms: number): void {
    this.#THROTTLE_MS = Math.max(0, ms);
  }

  pause(): void {
    this.#isTracking = false;
  }

  resume(): void {
    this.#isTracking = true;
    this.#emitViewport();
  }

  destroy(): void {
    this.#isTracking = false;
    
    if (this.#throttleTimer) {
      clearTimeout(this.#throttleTimer);
      this.#throttleTimer = null;
    }

    const view = this.#controller.view;
    if (view) {
      view.un('change:center', this.#onViewportChange);
      view.un('change:resolution', this.#onViewportChange);
      view.un('change:rotation', this.#onViewportChange);
    }
  }
}
