// src/services/RadarService.ts
// RainViewer radar/satellite overlay service

import { eventBus } from '../core/EventBus.ts';
import type { IRadarService } from '../core/Application.ts';
import { API_ENDPOINTS, RADAR_ANIMATION_INTERVAL_MS } from '../core/Constants.ts';

interface RadarFrame {
  timestamp: number;
  url: string;
  bounds: [[number, number], [number, number]];
}

export class RadarService implements IRadarService {
  #map: any = null;
  #radarLayer: any = null;
  #frames: RadarFrame[] = [];
  #currentIndex = 0;
  #timer: ReturnType<typeof setInterval> | null = null;
  #playing = false;
  #overlayType: 'radar' | 'satellite' = 'radar';
  #opacity = 0.55;
  #initialized = false;

  constructor() {
    eventBus.on('radar:toggle', (data: { enabled: boolean }) => {
      if (data.enabled) this.loadFrames();
      else this.destroy();
    });
    eventBus.on('radar:type', (data: { type: 'radar' | 'satellite' }) => this.setOverlayType(data.type));
    eventBus.on('radar:play', (data: { playing: boolean }) => this.setPlaying(data.playing));
    eventBus.on('radar:opacity', (data: { opacity: number }) => this.setOpacity(data.opacity));
    eventBus.on('radar:next', () => this.nextFrame());
    eventBus.on('radar:prev', () => this.prevFrame());
  }

  init(map: any): void {
    this.#map = map;
    this.#initialized = true;
  }

  async loadFrames(): Promise<void> {
    try {
      const response = await fetch(API_ENDPOINTS.RAINVIEWER_API);
      if (!response.ok) throw new Error(`RainViewer API error: ${response.status}`);
      
      const data = await response.json();
      
      if (this.#overlayType === 'radar') {
        this.#frames = (data.radar?.past || []).map((frame: any) => ({
          timestamp: frame.time * 1000,
          url: `https://tilecache.rainviewer.com/v2/radar/${frame.path}/256/{z}/{x}/{y}/1/1_1.png`,
          bounds: [[-90, -180], [90, 180]],
        }));
      } else {
        this.#frames = (data.satellite?.past || []).map((frame: any) => ({
          timestamp: frame.time * 1000,
          url: `https://tilecache.rainviewer.com/v2/satellite/${frame.path}/256/{z}/{x}/{y}/1/1_1.png`,
          bounds: [[-90, -180], [90, 180]],
        }));
      }

      if (this.#frames.length > 0) {
        this.#currentIndex = this.#frames.length - 1;
        this.#showFrame(this.#currentIndex);
        eventBus.emit('radar:frames-loaded', { count: this.#frames.length });
      }
    } catch (error) {
      console.error('Failed to load radar frames:', error);
      eventBus.emit('radar:error', { error });
    }
  }

  #showFrame(index: number): void {
    if (!this.#map || !this.#frames[index]) return;

    const frame = this.#frames[index];
    
    // Remove existing layer
    if (this.#radarLayer) {
      this.#map.removeLayer(this.#radarLayer);
    }

    // Create new tile layer
    // Note: This requires OpenLayers - in the real implementation,
    // we'd use the map service's internal map instance
    // For now, we emit an event for the map service to handle
    eventBus.emit('radar:show-frame', { 
      frame, 
      index, 
      opacity: this.#opacity 
    });
  }

  setOverlayType(type: 'radar' | 'satellite'): void {
    if (this.#overlayType !== type) {
      this.#overlayType = type;
      this.#frames = [];
      this.#currentIndex = 0;
      if (this.#initialized) {
        this.loadFrames();
      }
    }
  }

  setPlaying(playing: boolean): void {
    this.#playing = playing;
    
    if (playing) {
      this.#timer = setInterval(() => {
        this.nextFrame();
      }, RADAR_ANIMATION_INTERVAL_MS);
    } else if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
  }

  setOpacity(opacity: number): void {
    this.#opacity = Math.max(0, Math.min(1, opacity));
    if (this.#radarLayer) {
      this.#radarLayer.setOpacity(this.#opacity);
    }
  }

  nextFrame(): void {
    if (this.#frames.length === 0) return;
    this.#currentIndex = (this.#currentIndex + 1) % this.#frames.length;
    this.#showFrame(this.#currentIndex);
  }

  prevFrame(): void {
    if (this.#frames.length === 0) return;
    this.#currentIndex = (this.#currentIndex - 1 + this.#frames.length) % this.#frames.length;
    this.#showFrame(this.#currentIndex);
  }

  getCurrentFrame(): RadarFrame | null {
    return this.#frames[this.#currentIndex] || null;
  }

  getFrames(): RadarFrame[] {
    return [...this.#frames];
  }

  isPlaying(): boolean {
    return this.#playing;
  }

  getOverlayType(): 'radar' | 'satellite' {
    return this.#overlayType;
  }

  destroy(): void {
    if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
    if (this.#radarLayer && this.#map) {
      this.#map.removeLayer(this.#radarLayer);
    }
    this.#radarLayer = null;
    this.#frames = [];
    this.#playing = false;
  }
}

export const radarService = new RadarService();
export default radarService;
