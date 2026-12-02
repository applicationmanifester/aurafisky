// src/services/map/MarkerManager.ts
// Marker management - handles all map markers, overlays, and bookmarks

import { eventBus } from '../../core/EventBus.ts';
import type { Location, MarkerOptions, ServiceStatus } from '../../core/Application.ts';
import { MapController } from './MapController.ts';

import Overlay from 'ol/Overlay.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import { Style, Icon, Text, Fill, Stroke, Circle as CircleStyle } from 'ol/style.js';
import { fromLonLat } from 'ol/proj.js';

interface Marker {
  id: string;
  location: Location;
  overlay: Overlay;
  element: HTMLElement;
  draggable: boolean;
}

export class MarkerManager {
  #controller: MapController;
  #markerOverlay: Overlay | null = null;
  #markerElement: HTMLElement | null = null;
  #bookmarkLayer: VectorLayer<VectorSource> | null = null;
  #homeMarkerOverlay: Overlay | null = null;
  #homeMarkerElement: HTMLElement | null = null;
  #markers = new Map<string, Marker>();
  #status: ServiceStatus = { status: 'idle' };

  constructor(controller: MapController) {
    this.#controller = controller;
  }

  get status(): ServiceStatus { return this.#status; }

  init(): void {
    this.#createMarkerOverlay();
    this.#createHomeMarkerOverlay();
    this.#createBookmarkLayer();
  }

  #createMarkerOverlay(): void {
    this.#markerElement = document.createElement('div');
    this.#markerElement.className = 'ol-marker';
    this.#markerElement.innerHTML = '<div class="marker-pin"></div>';

    this.#markerOverlay = new Overlay({
      element: this.#markerElement,
      positioning: 'bottom-center',
      stopEvent: false,
    });
    this.#controller.map?.addOverlay(this.#markerOverlay);
  }

  #createHomeMarkerOverlay(): void {
    this.#homeMarkerElement = document.createElement('div');
    this.#homeMarkerElement.className = 'ol-home-marker';
    this.#homeMarkerElement.innerHTML = '<div class="home-pin" aria-label="Home location"></div>';

    this.#homeMarkerOverlay = new Overlay({
      element: this.#homeMarkerElement,
      positioning: 'bottom-center',
      stopEvent: false,
    });
    this.#controller.map?.addOverlay(this.#homeMarkerOverlay);
  }

  #createBookmarkLayer(): void {
    const source = new VectorSource();
    this.#bookmarkLayer = new VectorLayer({
      source,
      style: (feature) => {
        const isHome = feature.get('isHome');
        return new Style({
          image: new Icon({
            src: isHome ? 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJMMTMuMDkgOC4yNkwyMCA5TDEzLjA5IDE1Ljc0TDEyIDIyTDEwLjkxIDE1Ljc0TDQgOUwxMC45MSA4LjI2TDEyIDJaIiBmaWxsPSIjMDA3QUZGIi8+Cjwvc3ZnPg==' : 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJDMjEuNDkzNCAyIDIyIDEyLjUwNjYgMjIgMjJDMjIgMzEuNDkzNCAxMS40OTM0IDIyIDEyIDIyQzEyLjUwNjYgMjIgMTMgMjEuNDkzNCAxMyAyMUMxMyAxOS44OTU0IDEyLjUwNjYgMTkgMTIgMTlDMTEuNDkzNCAxOSAxMSAxOC4zOTM0IDExIDE3QzExIDE1Ljg5NTQgMTEuNDkzNCAxNSAxMiAxNUMxMi41MDY2IDE1IDEzIDE0LjEwNDYgMTMgMTNDMTMgMTEuODk1NCAxMi41MDY2IDEyIDEyIDEyWiIgZmlsbD0iIzMzOTlGZiIvPgo8L3N2Zz4=',
            anchor: [0.5, 1],
            scale: 0.8,
          }),
          text: feature.get('label') ? new Text({
            text: feature.get('label'),
            offsetY: -30,
            fill: new Fill({ color: '#fff' }),
            stroke: new Stroke({ color: '#000', width: 3 }),
            font: '12px Inter, system-ui',
          }) : undefined,
        });
      },
      zIndex: 100,
    });
    this.#controller.map?.addLayer(this.#bookmarkLayer);
  }

  add(location: Location, options?: MarkerOptions): void {
    const id = options?.id || crypto.randomUUID();
    
    // Remove existing marker with same ID
    this.remove(id);

    const element = document.createElement('div');
    element.className = `ol-marker ${options?.className || ''}`;
    element.innerHTML = options?.icon 
      ? `<img src="${options.icon}" alt="marker" />`
      : '<div class="marker-pin"></div>';

    const overlay = new Overlay({
      element,
      positioning: 'bottom-center',
      stopEvent: false,
    });

    this.#controller.map?.addOverlay(overlay);
    overlay.setPosition(fromLonLat([location.lng, location.lat]));

    const marker: Marker = { id, location, overlay, element, draggable: options?.draggable ?? false };
    this.#markers.set(id, marker);

    if (options?.draggable) {
      this.#makeDraggable(marker);
    }
  }

  #makeDraggable(marker: Marker): void {
    const element = marker.element;
    let isDragging = false;
    let startPos: { x: number; y: number } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      startPos = { x: e.clientX, y: e.clientY };
      element.setPointerCapture(e.pointerId);
      element.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || !startPos) return;
      const dx = e.clientX - startPos.x;
      const dy = e.clientY - startPos.y;
      if (Math.hypot(dx, dy) > 2) {
        const map = this.#controller.map!;
        const pixel = map.getEventPixel(e.originalEvent as any);
        const coord = map.getCoordinateFromPixel(pixel);
        const [lng, lat] = fromLonLat(coord);
        marker.overlay.setPosition(coord);
        marker.location = { ...marker.location, lat, lng };
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      element.releasePointerCapture(e.pointerId);
      element.style.cursor = 'grab';
      eventBus.emit('marker:dragend', { id: marker.id, location: marker.location });
    };

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('pointerleave', onPointerUp);
    element.style.cursor = 'grab';

    // Store cleanup
    (element as any)._dragCleanup = () => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('pointerleave', onPointerUp);
    };
  }

  remove(id: string): void {
    const marker = this.#markers.get(id);
    if (!marker) return;

    this.#controller.map?.removeOverlay(marker.overlay);
    if ((marker.element as any)._dragCleanup) {
      (marker.element as any)._dragCleanup();
    }
    this.#markers.delete(id);
  }

  clear(): void {
    for (const [id] of this.#markers) {
      this.remove(id);
    }
  }

  addBookmark(bookmark: Location & { id: string; label?: string; isHome?: boolean }): void {
    if (!this.#bookmarkLayer) return;
    
    const feature = new Feature({
      geometry: new Point(fromLonLat([bookmark.lng, bookmark.lat])),
      id: bookmark.id,
      label: bookmark.label || bookmark.name,
      isHome: bookmark.isHome ?? false,
    });
    feature.setId(bookmark.id);
    this.#bookmarkLayer.getSource()!.addFeature(feature);
  }

  removeBookmark(id: string): void {
    if (!this.#bookmarkLayer) return;
    const feature = this.#bookmarkLayer.getSource()!.getFeatureById(id);
    if (feature) this.#bookmarkLayer.getSource()!.removeFeature(feature);
  }

  clearBookmarks(): void {
    this.#bookmarkLayer?.getSource()?.clear();
  }

  setHomeMarker(location: Location | null): void {
    if (location) {
      this.#homeMarkerOverlay?.setPosition(fromLonLat([location.lng, location.lat]));
    } else {
      this.#homeMarkerOverlay?.setPosition(undefined);
    }
  }

  showMarker(show: boolean): void {
    if (this.#markerElement) {
      this.#markerElement.style.display = show ? 'block' : 'none';
    }
  }

  getMarker(id: string): Marker | undefined {
    return this.#markers.get(id);
  }

  destroy(): void {
    this.clear();
    this.clearBookmarks();
    
    if (this.#markerOverlay) {
      this.#controller.map?.removeOverlay(this.#markerOverlay);
      this.#markerOverlay = null;
    }
    if (this.#homeMarkerOverlay) {
      this.#controller.map?.removeOverlay(this.#homeMarkerOverlay);
      this.#homeMarkerOverlay = null;
    }
    if (this.#bookmarkLayer) {
      this.#controller.map?.removeLayer(this.#bookmarkLayer);
      this.#bookmarkLayer = null;
    }
    this.#markerElement = null;
    this.#homeMarkerElement = null;
  }
}
