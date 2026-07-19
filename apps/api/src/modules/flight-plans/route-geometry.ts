import {
  WAYPOINT_AXIS_ORDER,
  WAYPOINT_SRID,
  type WaypointLocation,
  toWaypointPointWkt,
} from './waypoint-location';

export const ROUTE_GEOMETRY_FROM_WKT_SQL = "ST_GeomFromText(?, 4326, 'axis-order=long-lat')";

export type RouteGeometryPoint = WaypointLocation;

/**
 * Route geometry represents only the saved outbound plan. Return-to-home is a
 * calculated leg and must not be persisted as an additional primary waypoint.
 */
export function toRouteLineStringWkt(points: readonly RouteGeometryPoint[]): string {
  if (points.length < 2) {
    throw new RangeError('A route LINESTRING requires at least two coordinates');
  }

  const coordinates = points.map((point) => {
    const pointWkt = toWaypointPointWkt(point);
    return pointWkt.slice('POINT('.length, -1);
  });

  return `LINESTRING(${coordinates.join(', ')})`;
}

export function getRouteGeometryMetadata(): Readonly<{
  axisOrder: typeof WAYPOINT_AXIS_ORDER;
  srid: typeof WAYPOINT_SRID;
}> {
  return { axisOrder: WAYPOINT_AXIS_ORDER, srid: WAYPOINT_SRID };
}
