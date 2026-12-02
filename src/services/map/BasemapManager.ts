// src/services/map/BasemapManager.ts
// Basemap management - handles all basemap layers, styles, and switching

import { eventBus } from '../../core/EventBus.ts';
import type { MapMode, ServiceStatus } from '../../core/Application.ts';
import { MAP_MODES, TILE_URLS, BASEMAP_LOAD_RETRY_ATTEMPTS, BASEMAP_LOAD_RETRY_BASE_DELAY_MS } from '../../core/Constants.ts';
import { MapController } from './MapController.ts';

import LayerGroup from 'ol/layer/Group.js';
import TileLayer from 'ol/layer/Tile.js';
import XYZ from 'ol/source/XYZ.js';
import { apply as applyMapboxStyle, getLayers as getMapboxLayers } from 'ol-mapbox-style';
import { localizeGlStyle } from '../../../modules/map-language.js';
import { isVectorViewportReady } from '../../../modules/basemap-ready.js';

interface BasemapGroup {
  light: LayerGroup;
  dark: LayerGroup;
  factories: Record<string, () => LayerGroup>;
  cache: Record<string, LayerGroup>;
  currentStyle: MapMode;
  currentGroup: LayerGroup;
}

export class BasemapManager {
  #controller: MapController;
  #basemaps: BasemapGroup | null = null;
  #instantFallbackTiles: { light: TileLayer; dark: TileLayer } | null = null;
  #glStyles: Record<string, any> = {};
  #glBasemapReady: Record<string, boolean> = {};
  #basemapLoadPromises: Record<string, Promise<void>> = {};
  #currentOpacity = 1;
  #placeLabelsEnabled = false;
  #terrainOverlayEnabled = false;
  #mapLanguage = 'local';
  #terminatorEnabled = false;
  #status: ServiceStatus = { status: 'idle' };

  constructor(controller: MapController) {
    this.#controller = controller;
  }

  get status(): ServiceStatus { return this.#status; }

  async init(): Promise<void> {
    this.#initBasemaps();
    await this.loadCurrentStyle();
  }

  #initBasemaps(): void {
    // Instant fallback tiles for immediate display
    const instantLightTile = new TileLayer({
      visible: true,
      source: new XYZ({
        url: TILE_URLS.OSM,
        maxZoom: 19,
        crossOrigin: 'anonymous',
        cacheSize: 2048,
        attributions: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }),
      zIndex: 0,
    });

    const instantDarkTile = new TileLayer({
      visible: true,
      className: 'ol-dark-tile',
      source: new XYZ({
        url: TILE_URLS.OSM,
        maxZoom: 19,
        crossOrigin: 'anonymous',
        cacheSize: 2048,
        attributions: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }),
      zIndex: 0,
    });

    this.#instantFallbackTiles = { light: instantLightTile, dark: instantDarkTile };

    // Base layer groups
    const lightBasemap = new LayerGroup({ layers: [instantLightTile] });
    const darkBasemap = new LayerGroup({ layers: [instantDarkTile] });

    // Factory functions for each basemap style
    const factories: Record<string, () => LayerGroup> = {
      street: () => this.#createStreetBasemap(),
      dark: () => this.#createDarkBasemap(),
      satellite: () => this.#createSatelliteBasemap(),
      hybrid: () => this.#createHybridBasemap(),
      terrain: () => this.#createTerrainBasemap(),
      hillshade: () => this.#createHillshadeBasemap(),
      opentopo: () => this.#createOpenTopoBasemap(),
      ocean: () => this.#createOceanBasemap(),
      natgeo: () => this.#createNatGeoBasemap(),
      gray: () => this.#createGrayBasemap(),
      darkgray: () => this.#createDarkGrayBasemap(),
      hillshadedark: () => this.#createHillshadeDarkBasemap(),
      transport: () => this.#createTransportBasemap(),
    };

    this.#basemaps = {
      light: lightBasemap,
      dark: darkBasemap,
      factories,
      cache: {},
      currentStyle: 'street',
      currentGroup: lightBasemap,
    };

    this.#controller.setBaseLayerGroup(lightBasemap);
  }

  async loadCurrentStyle(): Promise<void> {
    if (!this.#basemaps) return;
    await this.loadBasemap(this.#basemaps.currentStyle);
  }

  async loadBasemap(style: MapMode): Promise<void> {
    if (!this.#basemaps) return;
    
    // Return existing promise if already loading
    if (this.#basemapLoadPromises[style]) {
      return this.#basemapLoadPromises[style];
    }

    const promise = this.#doLoadBasemap(style);
    this.#basemapLoadPromises[style] = promise;
    
    try {
      await promise;
    } finally {
      delete this.#basemapLoadPromises[style];
    }
  }

  async #doLoadBasemap(style: MapMode): Promise<void> {
    if (!this.#basemaps) return;

    // Check cache first
    if (this.#basemaps.cache[style]) {
      await this.#switchToCachedBasemap(style);
      return;
    }

    // Check if it's a vector style
    const isVectorStyle = ['street', 'dark', 'satellite', 'hybrid', 'terrain', 'transport'].includes(style);
    
    if (isVectorStyle) {
      await this.#loadVectorBasemap(style);
    } else {
      await this.#loadRasterBasemap(style);
    }
  }

  async #loadVectorBasemap(style: MapMode): Promise<void> {
    if (!this.#basemaps) return;

    const styleUrls: Record<string, string> = {
      street: 'https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/resources/styles/root.json',
      dark: 'https://basemaps.arcgis.com/arcgis/rest/services/World_Dark_Gray_Base_v2/VectorTileServer/resources/styles/root.json',
      satellite: 'https://basemaps.arcgis.com/arcgis/rest/services/World_Imagery_v2/VectorTileServer/resources/styles/root.json',
      hybrid: 'https://basemaps.arcgis.com/arcgis/rest/services/World_Imagery_v2/VectorTileServer/resources/styles/root.json',
      terrain: 'https://basemaps.arcgis.com/arcgis/rest/services/World_Topo_Base/VectorTileServer/resources/styles/root.json',
      transport: 'https://basemaps.arcgis.com/arcgis/rest/services/Reference/World_Transportation/VectorTileServer/resources/styles/root.json',
    };

    const styleUrl = styleUrls[style];
    if (!styleUrl) throw new Error(`No style URL for ${style}`);

    // Load GL style
    let glStyle: any;
    try {
      const response = await fetch(styleUrl);
      glStyle = await response.json();
    } catch (err) {
      console.warn(`[BasemapManager] Failed to load style ${style}, using fallback`);
      return;
    }

    // Localize style
    localizeGlStyle(glStyle, this.#mapLanguage);

    // Apply style with retry
    for (let attempt = 0; attempt < BASEMAP_LOAD_RETRY_ATTEMPTS; attempt++) {
      try {
        const layers = await applyMapboxStyle(this.#controller.map!, glStyle, {
          sourceFactory: (source) => {
            if (source.type === 'vector') {
              return new ol.source.VectorTile({
                format: new ol.format.MVT(),
                url: source.tiles[0],
                maxZoom: 14,
                tileGrid: ol.tilegrid.createXYZ({ maxZoom: 14 }),
              });
            }
            return null;
          },
        });

        const group = new LayerGroup({ layers });
        this.#basemaps!.cache[style] = group;
        this.#glStyles[style] = glStyle;
        this.#glBasemapReady[style] = true;
        await this.#switchToCachedBasemap(style);
        return;
      } catch (err) {
        if (attempt === BASEMAP_LOAD_RETRY_ATTEMPTS - 1) throw err;
        await new Promise(r => setTimeout(r, BASEMAP_LOAD_RETRY_BASE_DELAY_MS * Math.pow(2, attempt)));
      }
    }
  }

  async #loadRasterBasemap(style: MapMode): Promise<void> {
    if (!this.#basemaps) return;

    const tileUrls: Record<string, string> = {
      opentopo: TILE_URLS.OPENTOPO,
      hillshade: TILE_URLS.ESRI_HILLSHADE,
      ocean: TILE_URLS.ESRI_OCEAN,
      natgeo: TILE_URLS.ESRI_NATGEO,
      gray: TILE_URLS.ESRI_LIGHT_GRAY_BASE,
      darkgray: TILE_URLS.ESRI_DARK_GRAY_BASE,
      hillshadedark: TILE_URLS.ESRI_HILLSHADE_DARK,
    };

    const url = tileUrls[style];
    if (!url) throw new Error(`No tile URL for ${style}`);

    const tileLayer = new TileLayer({
      source: new XYZ({
        url,
        maxZoom: 19,
        crossOrigin: 'anonymous',
        cacheSize: 2048,
      }),
      opacity: this.#currentOpacity,
    });

    // Add reference labels for some styles
    let referenceLayer: TileLayer | null = null;
    if (['gray', 'darkgray', 'ocean', 'terrain'].includes(style)) {
      const refUrls: Record<string, string> = {
        gray: TILE_URLS.ESRI_LIGHT_GRAY_REF,
        darkgray: TILE_URLS.ESRI_DARK_GRAY_REF,
        ocean: TILE_URLS.ESRI_OCEAN_REF,
        terrain: TILE_URLS.ESRI_REFERENCE,
      };
      referenceLayer = new TileLayer({
        source: new XYZ({ url: refUrls[style]!, maxZoom: 19, crossOrigin: 'anonymous', cacheSize: 2048 }),
      });
    }

    const layers = referenceLayer ? [tileLayer, referenceLayer] : [tileLayer];
    const group = new LayerGroup({ layers });
    this.#basemaps.cache[style] = group;
    await this.#switchToCachedBasemap(style);
  }

  async #switchToCachedBasemap(style: MapMode): Promise<void> {
    if (!this.#basemaps || !this.#basemaps.cache[style]) return;

    const group = this.#basemaps.cache[style];
    const isDark = ['dark', 'satellite', 'darkgray', 'hillshadedark', 'natgeo'].includes(style);

    // Show/hide instant fallback
    if (this.#instantFallbackTiles) {
      this.#instantFallbackTiles.light.setVisible(!isDark);
      this.#instantFallbackTiles.dark.setVisible(isDark);
    }

    // Switch basemap group
    if (this.#basemaps.currentGroup) {
      this.#controller.map?.removeLayer(this.#basemaps.currentGroup);
    }
    this.#controller.map?.getLayers().insertAt(0, group);
    this.#basemaps.currentGroup = group;
    this.#basemaps.currentStyle = style;

    // Apply opacity
    group.getLayers().forEach(layer => layer.setOpacity(this.#currentOpacity));

    // Apply terrain overlay if enabled
    this.#applyTerrainOverlay();

    eventBus.emit('map:style-change', style);
  }

  setStyle(style: MapMode): void {
    if (!this.#basemaps || !MAP_MODES.includes(style)) return;
    this.#basemaps.currentStyle = style;
    this.loadBasemap(style);
  }

  setOpacity(opacity: number): void {
    this.#currentOpacity = Math.max(0, Math.min(1, opacity));
    if (this.#basemaps?.currentGroup) {
      this.#basemaps.currentGroup.getLayers().forEach(layer => layer.setOpacity(this.#currentOpacity));
    }
  }

  showTerrain(show: boolean): void {
    this.#terrainOverlayEnabled = show;
    this.#applyTerrainOverlay();
  }

  showLabels(show: boolean): void {
    this.#placeLabelsEnabled = show;
    // Would need to toggle label layers in vector styles
  }

  #applyTerrainOverlay(): void {
    // Terrain overlay implementation would go here
  }

  #createStreetBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createDarkBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createSatelliteBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createHybridBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createTerrainBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createHillshadeBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createOpenTopoBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createOceanBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createNatGeoBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createGrayBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createDarkGrayBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createHillshadeDarkBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }
  #createTransportBasemap(): LayerGroup { return new LayerGroup({ layers: [] }); }

  destroy(): void {
    this.#basemaps = null;
    this.#instantFallbackTiles = null;
    this.#glStyles = {};
    this.#glBasemapReady = {};
    this.#basemapLoadPromises = {};
  }
}

// Need to import ol for VectorTile source
import * as ol from 'ol';
import VectorTile from 'ol/source/VectorTile.js';
import MVT from 'ol/format/MVT.js';
import { createXYZ } from 'ol/tilegrid.js';
