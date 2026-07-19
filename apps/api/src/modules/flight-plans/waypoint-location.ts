export const WAYPOINT_SRID = 4326;
export const WAYPOINT_AXIS_ORDER = 'long-lat';
export const WAYPOINT_GEOMETRY_FROM_WKT_SQL = "ST_GeomFromText(?, 4326, 'axis-order=long-lat')";

export type WaypointLocation = Readonly<{
  latitude: number;
  longitude: number;
}>;

function isValidLatitude(latitude: number): boolean {
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90;
}

function isValidLongitude(longitude: number): boolean {
  return Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

/**
 * MySQL's geographic SRID input requires an explicit long-lat axis order.
 * Domain and API callers always provide latitude and longitude by their names.
 */
export function toWaypointPointWkt(location: WaypointLocation): string {
  if (!isValidLatitude(location.latitude) || !isValidLongitude(location.longitude)) {
    throw new RangeError('Waypoint coordinates must be valid latitude and longitude values');
  }

  return `POINT(${location.longitude} ${location.latitude})`;
}

export function fromWaypointPointWkt(value: string): WaypointLocation {
  const match = /^POINT\(([^\s]+)\s+([^\s]+)\)$/i.exec(value.trim());

  if (match === null) {
    throw new RangeError('Waypoint geometry is not a POINT WKT value');
  }

  const longitude = Number(match[1]);
  const latitude = Number(match[2]);

  if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) {
    throw new RangeError('Waypoint geometry contains invalid latitude or longitude values');
  }

  return { latitude, longitude };
}
