import type { RestrictedZoneAnalysisZone } from '../api/analysis-api';
import type { EditableRoutePoint } from './route-geojson';

type Position = [number, number];

export type RestrictedZoneFeatureCollection = Readonly<{
  features: readonly Readonly<{
    geometry: RestrictedZoneAnalysisZone['geometry'];
    properties: Readonly<{
      label: string;
      severity: string;
      type: string;
      zoneId: string;
    }>;
    type: 'Feature';
  }>[];
  type: 'FeatureCollection';
}>;

export type RouteSegmentFeature = Readonly<{
  geometry: Readonly<{ coordinates: readonly Position[]; type: 'LineString' }>;
  properties: Record<string, never>;
  type: 'Feature';
}>;

export const restrictedZoneSourceId = 'restricted-zone-analysis-zones';
export const restrictedZoneProhibitedFillLayerId = 'restricted-zone-prohibited-fill';
export const restrictedZoneWarningFillLayerId = 'restricted-zone-warning-fill';
export const restrictedZoneOutlineLayerId = 'restricted-zone-outline';
export const restrictedZoneLabelLayerId = 'restricted-zone-label';
export const restrictedZoneSelectedLayerId = 'restricted-zone-selected';
export const restrictedZoneSelectedSegmentSourceId = 'restricted-zone-selected-segment';
export const restrictedZoneSelectedSegmentLayerId = 'restricted-zone-selected-segment-line';

const emptyFeatureCollection: RestrictedZoneFeatureCollection = {
  features: [],
  type: 'FeatureCollection',
};

function validPoint(point: EditableRoutePoint): boolean {
  return (
    Number.isFinite(point.longitude) &&
    Number.isFinite(point.latitude) &&
    point.longitude >= -180 &&
    point.longitude <= 180 &&
    point.latitude >= -90 &&
    point.latitude <= 90
  );
}

export function getRestrictedZoneGeoJson(
  zones: readonly RestrictedZoneAnalysisZone[],
): RestrictedZoneFeatureCollection {
  return {
    features: zones.map((zone) => ({
      geometry: zone.geometry,
      properties: {
        label: `${zone.type === 'PROHIBITED' ? 'Prohibited' : 'Warning'}: ${zone.name}`,
        severity: zone.severity,
        type: zone.type,
        zoneId: zone.id,
      },
      type: 'Feature',
    })),
    type: 'FeatureCollection',
  };
}

export function getEmptyRestrictedZoneGeoJson(): RestrictedZoneFeatureCollection {
  return emptyFeatureCollection;
}

export function getSelectedZoneGeoJson(
  zone: RestrictedZoneAnalysisZone | undefined,
): RestrictedZoneFeatureCollection {
  return zone === undefined ? emptyFeatureCollection : getRestrictedZoneGeoJson([zone]);
}

export function getSelectedSegmentGeoJson(
  points: readonly EditableRoutePoint[],
  finding: RestrictedZoneAnalysisZone['findings'][number] | undefined,
): RouteSegmentFeature {
  const segment = finding?.segment;
  if (segment === null || segment === undefined) {
    return { geometry: { coordinates: [], type: 'LineString' }, properties: {}, type: 'Feature' };
  }

  const validPoints = points.filter(validPoint);
  const from = segment.isReturnHome ? validPoints.at(-1) : validPoints[segment.index];
  const to = segment.isReturnHome ? validPoints[0] : validPoints[segment.index + 1];
  if (from === undefined || to === undefined) {
    return { geometry: { coordinates: [], type: 'LineString' }, properties: {}, type: 'Feature' };
  }

  return {
    geometry: {
      coordinates: [
        [from.longitude, from.latitude] as Position,
        [to.longitude, to.latitude] as Position,
      ],
      type: 'LineString',
    },
    properties: {},
    type: 'Feature',
  };
}

export function getZoneBounds(zone: RestrictedZoneAnalysisZone): readonly Position[] {
  return zone.geometry.coordinates.flatMap((polygon) =>
    polygon.flatMap((ring) =>
      ring.map(([longitude, latitude]) => [longitude, latitude] as Position),
    ),
  );
}
