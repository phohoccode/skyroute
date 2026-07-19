import type * as maplibre from 'maplibre-gl';

export type MapLibreModule = typeof maplibre;

export function loadMapLibre(): Promise<MapLibreModule> {
  return import('maplibre-gl');
}
