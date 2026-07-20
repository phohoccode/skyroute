import {
  normalizeRestrictedZoneGeoJson,
  type GeoJsonLinearRing,
  type RestrictedZoneGeoJson,
} from './restricted-zone-geometry';

export type RestrictedZoneMultiPolygonGeoJson = Readonly<{
  type: 'MultiPolygon';
  coordinates: readonly (readonly GeoJsonLinearRing[])[];
}>;

function invalidGeometry(): Error {
  return new Error('Restricted-zone geometry is unavailable for this analysis.');
}

function parseGeoJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw invalidGeometry();
  }
}

/**
 * Converts MySQL ST_AsGeoJSON output into the only geometry shape exposed by
 * the restricted-zone analysis API. Coordinates retain MySQL's SRID 4326
 * longitude-latitude axis order and are never rounded for presentation.
 */
export function toRestrictedZoneMultiPolygonGeoJson(
  value: unknown,
): RestrictedZoneMultiPolygonGeoJson {
  const parsed = parseGeoJson(value);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('type' in parsed) ||
    (parsed as Readonly<{ type?: unknown }>).type !== 'MultiPolygon' ||
    !('coordinates' in parsed)
  ) {
    throw invalidGeometry();
  }

  try {
    const coordinates = normalizeRestrictedZoneGeoJson(parsed as RestrictedZoneGeoJson);
    return { coordinates, type: 'MultiPolygon' };
  } catch {
    throw invalidGeometry();
  }
}

export type RestrictedZoneRepresentativeLocation = Readonly<{
  latitude: number;
  longitude: number;
}>;

export function toRestrictedZoneRepresentativeLocation(
  value: unknown,
): RestrictedZoneRepresentativeLocation | null {
  if (value === null || value === undefined) return null;

  const parsed = parseGeoJson(value);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('type' in parsed) ||
    (parsed as Readonly<{ type?: unknown }>).type !== 'Point' ||
    !('coordinates' in parsed)
  ) {
    throw invalidGeometry();
  }

  const coordinates = (parsed as Readonly<{ coordinates?: unknown }>).coordinates;
  if (
    !Array.isArray(coordinates) ||
    coordinates.length !== 2 ||
    typeof coordinates[0] !== 'number' ||
    typeof coordinates[1] !== 'number' ||
    !Number.isFinite(coordinates[0]) ||
    !Number.isFinite(coordinates[1]) ||
    coordinates[0] < -180 ||
    coordinates[0] > 180 ||
    coordinates[1] < -90 ||
    coordinates[1] > 90
  ) {
    throw invalidGeometry();
  }

  return { latitude: coordinates[1], longitude: coordinates[0] };
}
