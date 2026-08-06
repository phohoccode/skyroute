import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

import { getMapDebugMode, recordMapDebug } from './route-map-debug';
import { getRouteLineGeoJson, routeLayerId, routeSourceId } from './route-geojson';
import {
  getEmptyRestrictedZoneGeoJson,
  getSelectedSegmentGeoJson,
  restrictedZoneLabelLayerId,
  restrictedZoneOutlineLayerId,
  restrictedZoneProhibitedFillLayerId,
  restrictedZoneSelectedLayerId,
  restrictedZoneSelectedSegmentLayerId,
  restrictedZoneSelectedSegmentSourceId,
  restrictedZoneSourceId,
  restrictedZoneWarningFillLayerId,
} from './restricted-zone-map';

const prohibitedPatternImageId = 'restricted-zone-prohibited-pattern';
const warningPatternImageId = 'restricted-zone-warning-pattern';
export const restrictedZoneSelectedSourceId = 'restricted-zone-selected';

function asGeoJsonData(data: unknown): Parameters<GeoJSONSource['setData']>[0] {
  return data as Parameters<GeoJSONSource['setData']>[0];
}

function createPatternImage(kind: 'PROHIBITED' | 'WARNING'): ImageData | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  if (context === null) return null;

  const image = context.createImageData(8, 8);
  const [red, green, blue] = kind === 'PROHIBITED' ? [127, 29, 29] : [146, 64, 14];
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if ((x + y) % 5 > 1) continue;
      const offset = (y * 8 + x) * 4;
      image.data[offset] = red;
      image.data[offset + 1] = green;
      image.data[offset + 2] = blue;
      image.data[offset + 3] = 220;
    }
  }
  return image;
}

function registerPattern(
  map: MapLibreMap,
  imageId: string,
  kind: 'PROHIBITED' | 'WARNING',
): boolean {
  if (typeof map.hasImage !== 'function' || typeof map.addImage !== 'function') return false;
  if (map.hasImage(imageId)) return true;
  const image = createPatternImage(kind);
  if (image === null) return false;
  try {
    map.addImage(imageId, image, { pixelRatio: 1 });
    return true;
  } catch {
    return false;
  }
}

function getFirstBasemapSymbolLayerId(map: MapLibreMap): string | undefined {
  return map.getStyle().layers?.find((layer) => layer.type === 'symbol')?.id;
}

function addLayerBeforeBasemapLabels(
  map: MapLibreMap,
  layer: LayerSpecification,
  beforeId: string | undefined,
): void {
  map.addLayer(layer, beforeId);
  recordMapDebug('addLayerCount', 'layer.added', { layerId: layer.id });
}

function ensureRestrictedZoneSources(map: MapLibreMap): void {
  if (map.getSource(restrictedZoneSourceId) === undefined) {
    map.addSource(restrictedZoneSourceId, {
      data: asGeoJsonData(getEmptyRestrictedZoneGeoJson()),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', { sourceId: restrictedZoneSourceId });
  }
  if (map.getSource(restrictedZoneSelectedSegmentSourceId) === undefined) {
    map.addSource(restrictedZoneSelectedSegmentSourceId, {
      data: asGeoJsonData(getSelectedSegmentGeoJson([], undefined)),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', {
      sourceId: restrictedZoneSelectedSegmentSourceId,
    });
  }
  if (map.getSource(restrictedZoneSelectedSourceId) === undefined) {
    map.addSource(restrictedZoneSelectedSourceId, {
      data: asGeoJsonData(getEmptyRestrictedZoneGeoJson()),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', {
      sourceId: restrictedZoneSelectedSourceId,
    });
  }
}

function ensureRestrictedZoneLayers(map: MapLibreMap): void {
  const beforeBasemapLabels = getFirstBasemapSymbolLayerId(map);
  const prohibitedPatternAvailable = registerPattern(map, prohibitedPatternImageId, 'PROHIBITED');
  const warningPatternAvailable = registerPattern(map, warningPatternImageId, 'WARNING');
  if (map.getLayer(restrictedZoneProhibitedFillLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        filter: ['==', ['get', 'type'], 'PROHIBITED'],
        id: restrictedZoneProhibitedFillLayerId,
        paint: {
          'fill-color': '#b91c1c',
          'fill-opacity': prohibitedPatternAvailable ? 0.22 : 0.34,
          ...(prohibitedPatternAvailable ? { 'fill-pattern': prohibitedPatternImageId } : {}),
        },
        source: restrictedZoneSourceId,
        type: 'fill',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneWarningFillLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        filter: ['==', ['get', 'type'], 'WARNING'],
        id: restrictedZoneWarningFillLayerId,
        paint: {
          'fill-color': '#d97706',
          'fill-opacity': warningPatternAvailable ? 0.2 : 0.32,
          ...(warningPatternAvailable ? { 'fill-pattern': warningPatternImageId } : {}),
        },
        source: restrictedZoneSourceId,
        type: 'fill',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneOutlineLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: restrictedZoneOutlineLayerId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['==', ['get', 'type'], 'PROHIBITED'], '#7f1d1d', '#92400e'],
          'line-dasharray': [
            'case',
            ['==', ['get', 'type'], 'PROHIBITED'],
            ['literal', [2, 1]],
            ['literal', [1, 2]],
          ],
          'line-width': 2,
        },
        source: restrictedZoneSourceId,
        type: 'line',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneLabelLayerId) === undefined) {
    map.addLayer({
      id: restrictedZoneLabelLayerId,
      layout: {
        'text-field': ['get', 'label'],
        'text-max-width': 12,
        'text-size': 11,
      },
      paint: { 'text-color': '#111827', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      source: restrictedZoneSourceId,
      type: 'symbol',
    });
    recordMapDebug('addLayerCount', 'layer.added', { layerId: restrictedZoneLabelLayerId });
  }
}

function ensureRestrictedZoneSelectionLayers(map: MapLibreMap): void {
  const beforeBasemapLabels = getFirstBasemapSymbolLayerId(map);
  if (map.getLayer(restrictedZoneSelectedLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: restrictedZoneSelectedLayerId,
        paint: { 'line-color': '#111827', 'line-width': 4 },
        source: restrictedZoneSelectedSourceId,
        type: 'line',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneSelectedSegmentLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: restrictedZoneSelectedSegmentLayerId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0f172a', 'line-dasharray': [1, 1], 'line-width': 6 },
        source: restrictedZoneSelectedSegmentSourceId,
        type: 'line',
      },
      beforeBasemapLabels,
    );
  }
}

function hideRestrictedZoneLayersForDebugging(map: MapLibreMap): void {
  if (getMapDebugMode() !== 'HIDE_RESTRICTED_ZONES') return;
  for (const layerId of [
    restrictedZoneProhibitedFillLayerId,
    restrictedZoneWarningFillLayerId,
    restrictedZoneOutlineLayerId,
    restrictedZoneLabelLayerId,
    restrictedZoneSelectedLayerId,
    restrictedZoneSelectedSegmentLayerId,
  ]) {
    if (map.getLayer(layerId) !== undefined) map.setLayoutProperty(layerId, 'visibility', 'none');
  }
}

export function ensureRouteMapStyleLayers(map: MapLibreMap): void {
  ensureRestrictedZoneSources(map);
  ensureRestrictedZoneLayers(map);
  if (map.getSource(routeSourceId) === undefined) {
    map.addSource(routeSourceId, {
      data: asGeoJsonData(getRouteLineGeoJson([])),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', { sourceId: routeSourceId });
  }
  if (map.getLayer(routeLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: routeLayerId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#2563eb', 'line-width': 4 },
        source: routeSourceId,
        type: 'line',
      },
      getFirstBasemapSymbolLayerId(map),
    );
  }
  ensureRestrictedZoneSelectionLayers(map);
  hideRestrictedZoneLayersForDebugging(map);
}

export function setGeoJsonSourceData(map: MapLibreMap, sourceId: string, data: unknown): void {
  const source = map.getSource(sourceId);
  if (source !== undefined && source.type === 'geojson') {
    (source as GeoJSONSource).setData(asGeoJsonData(data));
    recordMapDebug('setDataCount', 'source.setData', { sourceId });
  }
}
