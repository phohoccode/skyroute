import type { Map as MapLibreMap } from 'maplibre-gl';

export const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_VIETNAM_MAP_CENTER: [number, number] = [108.2772, 16.0544];
export const DEFAULT_VIETNAM_MAP_ZOOM = 5.2;

export function resolveMapStyleUrl(configuredStyleUrl: string | undefined): string {
  const normalizedStyleUrl = configuredStyleUrl?.trim();
  return normalizedStyleUrl === undefined || normalizedStyleUrl.length === 0
    ? DEFAULT_MAP_STYLE_URL
    : normalizedStyleUrl;
}

type MapStyleAccessor = Pick<MapLibreMap, 'getPaintProperty' | 'getStyle' | 'setPaintProperty'>;

function isDirectPropertyLookup(value: unknown): value is readonly ['get', string] {
  return (
    Array.isArray(value) && value.length === 2 && value[0] === 'get' && typeof value[1] === 'string'
  );
}

export function normalizeNullableNumericStyleProperties(map: MapStyleAccessor): void {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== 'fill-extrusion') continue;
    for (const property of ['fill-extrusion-base', 'fill-extrusion-height'] as const) {
      const value = map.getPaintProperty(layer.id, property);
      if (isDirectPropertyLookup(value)) {
        map.setPaintProperty(layer.id, property, ['coalesce', value, 0]);
      }
    }
  }
}
