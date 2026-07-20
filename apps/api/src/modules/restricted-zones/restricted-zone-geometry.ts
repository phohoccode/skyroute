export const RESTRICTED_ZONE_SRID = 4326;
export const RESTRICTED_ZONE_AXIS_ORDER = 'long-lat';
export const RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL =
  "ST_GeomFromText(?, 4326, 'axis-order=long-lat')";

export type GeoJsonPosition = readonly [number, number];
export type GeoJsonLinearRing = readonly GeoJsonPosition[];

export type RestrictedZoneGeoJson =
  | Readonly<{ type: 'Polygon'; coordinates: readonly GeoJsonLinearRing[] }>
  | Readonly<{ type: 'MultiPolygon'; coordinates: readonly (readonly GeoJsonLinearRing[])[] }>;

type MultiPolygonCoordinates = readonly (readonly GeoJsonLinearRing[])[];

function geometryError(message: string): RangeError {
  return new RangeError(`Restricted zone geometry is invalid: ${message}`);
}

function isPosition(value: unknown): value is GeoJsonPosition {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

function validatePosition(value: unknown): GeoJsonPosition {
  if (!isPosition(value)) {
    throw geometryError('each coordinate must contain exactly [longitude, latitude]');
  }

  const [longitude, latitude] = value;

  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    throw geometryError('coordinates must be finite numbers');
  }
  if (longitude < -180 || longitude > 180) {
    throw geometryError('longitude must be between -180 and 180');
  }
  if (latitude < -90 || latitude > 90) {
    throw geometryError('latitude must be between -90 and 90');
  }

  return [longitude, latitude];
}

function samePosition(left: GeoJsonPosition, right: GeoJsonPosition): boolean {
  return left[0] === right[0] && left[1] === right[1];
}

function normalizeRing(value: unknown): GeoJsonLinearRing {
  if (!Array.isArray(value) || value.length < 4) {
    throw geometryError('each linear ring must contain at least four coordinates');
  }

  const ring = value.map(validatePosition);
  const first = ring[0];
  const last = ring.at(-1);

  if (first === undefined || last === undefined || !samePosition(first, last)) {
    throw geometryError('each linear ring must be closed');
  }

  return ring;
}

function normalizePolygon(value: unknown): readonly GeoJsonLinearRing[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw geometryError('each polygon must contain an outer linear ring');
  }

  return value.map(normalizeRing);
}

export function normalizeRestrictedZoneGeoJson(
  value: RestrictedZoneGeoJson,
): MultiPolygonCoordinates {
  if (value.type === 'Polygon') {
    return [normalizePolygon(value.coordinates)];
  }
  if (value.type === 'MultiPolygon') {
    if (!Array.isArray(value.coordinates) || value.coordinates.length === 0) {
      throw geometryError('a MultiPolygon must contain at least one polygon');
    }

    return value.coordinates.map(normalizePolygon);
  }

  throw geometryError('only Polygon and MultiPolygon GeoJSON are supported');
}

function toWktRing(ring: GeoJsonLinearRing): string {
  return `(${ring.map(([longitude, latitude]) => `${longitude} ${latitude}`).join(', ')})`;
}

export function toRestrictedZoneMultiPolygonWkt(value: RestrictedZoneGeoJson): string {
  const polygons = normalizeRestrictedZoneGeoJson(value);

  return `MULTIPOLYGON(${polygons
    .map((polygon) => `(${polygon.map(toWktRing).join(', ')})`)
    .join(', ')})`;
}

export function getRestrictedZoneGeometryMetadata(): Readonly<{
  axisOrder: typeof RESTRICTED_ZONE_AXIS_ORDER;
  srid: typeof RESTRICTED_ZONE_SRID;
}> {
  return { axisOrder: RESTRICTED_ZONE_AXIS_ORDER, srid: RESTRICTED_ZONE_SRID };
}
