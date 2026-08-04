import type { RequestWithSession } from '@web/features/auth/api/api-client';

export type RestrictedZoneMapBounds = Readonly<{
  east: number;
  north: number;
  south: number;
  west: number;
}>;

export type RestrictedZoneMapZone = Readonly<{
  description: string | null;
  fetchedAt: string;
  geometry: Readonly<{
    coordinates: readonly (readonly (readonly (readonly [number, number])[])[])[];
    type: 'MultiPolygon';
  }>;
  geometryHash: string;
  id: string;
  importedAt: string;
  name: string;
  rowVersion: number;
  severity: string;
  sourceIssuedAt: string | null;
  source: Readonly<{ name: string; reference: string | null; version: number; zoneId: string }>;
  type: 'PROHIBITED' | 'WARNING';
  validity: Readonly<{ from: string; until: string | null }>;
}>;

export type RestrictedZoneMapResponse = Readonly<{
  dataVersion: string;
  effectiveAt: string;
  generatedAt: string;
  zones: readonly RestrictedZoneMapZone[];
}>;

const restrictedZoneMapBoundsPrecision = 4;
const restrictedZoneMapBoundsScale = 10 ** restrictedZoneMapBoundsPrecision;
export const RESTRICTED_ZONE_MAP_COVERAGE_MARGIN_RATIO = 0.5;

function outwardCoordinate(value: number, edge: 'MAX' | 'MIN'): number {
  const scaled = value * restrictedZoneMapBoundsScale;
  return (edge === 'MIN' ? Math.floor(scaled) : Math.ceil(scaled)) / restrictedZoneMapBoundsScale;
}

export function normalizeRestrictedZoneMapBounds(
  bounds: RestrictedZoneMapBounds,
): RestrictedZoneMapBounds {
  return {
    east: outwardCoordinate(Math.min(180, bounds.east), 'MAX'),
    north: outwardCoordinate(Math.min(90, bounds.north), 'MAX'),
    south: outwardCoordinate(Math.max(-90, bounds.south), 'MIN'),
    west: outwardCoordinate(Math.max(-180, bounds.west), 'MIN'),
  };
}

export function expandRestrictedZoneMapBounds(
  bounds: RestrictedZoneMapBounds,
  marginRatio = RESTRICTED_ZONE_MAP_COVERAGE_MARGIN_RATIO,
): RestrictedZoneMapBounds {
  const longitudeMargin = Math.max(0, bounds.east - bounds.west) * marginRatio;
  const latitudeMargin = Math.max(0, bounds.north - bounds.south) * marginRatio;
  return normalizeRestrictedZoneMapBounds({
    east: bounds.east + longitudeMargin,
    north: bounds.north + latitudeMargin,
    south: bounds.south - latitudeMargin,
    west: bounds.west - longitudeMargin,
  });
}

export function restrictedZoneMapBoundsContain(
  coverage: RestrictedZoneMapBounds,
  viewport: RestrictedZoneMapBounds,
): boolean {
  return (
    coverage.west <= viewport.west &&
    coverage.south <= viewport.south &&
    coverage.east >= viewport.east &&
    coverage.north >= viewport.north
  );
}

export const restrictedZoneMapQueryKeys = {
  all: ['restricted-zone-map'] as const,
  viewport: (bounds: RestrictedZoneMapBounds, effectiveAt: string) =>
    [
      'restricted-zone-map',
      effectiveAt,
      bounds.west,
      bounds.south,
      bounds.east,
      bounds.north,
    ] as const,
};

export function getRestrictedZoneMap(
  request: RequestWithSession,
  bounds: RestrictedZoneMapBounds,
  effectiveAt: string,
  signal?: AbortSignal,
): Promise<RestrictedZoneMapResponse> {
  const query = new URLSearchParams({
    east: String(bounds.east),
    effectiveAt,
    north: String(bounds.north),
    south: String(bounds.south),
    west: String(bounds.west),
  });
  return request<RestrictedZoneMapResponse>(
    `/restricted-zones/map?${query.toString()}`,
    signal === undefined ? undefined : { signal },
  );
}
