import { geodesicDistanceMeters } from '../flight-plans/route-calculation.service';

type TemplateRoutePoint = Readonly<{
  hoverSeconds: number | string;
  latitude: number;
  longitude: number;
  speedMps: number | string;
}>;

export type TemplateRouteBounds = Readonly<{
  east: number;
  north: number;
  south: number;
  west: number;
}>;

export type TemplateRouteSummary = Readonly<{
  centroidLatitude: number;
  centroidLongitude: number;
  routeBounds: TemplateRouteBounds;
  routeDistanceMeters: number;
  routeDurationSeconds: number;
  waypointCount: number;
}>;

function finiteNonNegative(value: number | string, field: string): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw new Error(`Invalid template route ${field}`);
  }
  return numeric;
}

function finitePositive(value: number | string, field: string): number {
  const numeric = finiteNonNegative(value, field);
  if (numeric === 0) throw new Error(`Invalid template route ${field}`);
  return numeric;
}

function roundedCoordinate(value: number): number {
  return Number(value.toFixed(7));
}

export function calculateTemplateRouteSummary(
  waypoints: readonly TemplateRoutePoint[],
): TemplateRouteSummary {
  const home = waypoints[0];
  const last = waypoints.at(-1);
  if (home === undefined || last === undefined || waypoints.length < 2) {
    throw new Error('Template route must contain a home point and waypoint');
  }

  let routeDistanceMeters = 0;
  let routeDurationSeconds = 0;
  let west = 180;
  let east = -180;
  let south = 90;
  let north = -90;

  for (const [index, waypoint] of waypoints.entries()) {
    if (
      !Number.isFinite(waypoint.latitude) ||
      !Number.isFinite(waypoint.longitude) ||
      waypoint.latitude < -90 ||
      waypoint.latitude > 90 ||
      waypoint.longitude < -180 ||
      waypoint.longitude > 180
    ) {
      throw new Error('Invalid template route coordinate');
    }
    west = Math.min(west, waypoint.longitude);
    east = Math.max(east, waypoint.longitude);
    south = Math.min(south, waypoint.latitude);
    north = Math.max(north, waypoint.latitude);
    if (index === 0) continue;
    const previous = waypoints[index - 1];
    if (previous === undefined) throw new Error('Invalid template route order');
    const distance = geodesicDistanceMeters(previous, waypoint);
    routeDistanceMeters += distance;
    routeDurationSeconds +=
      distance / finitePositive(waypoint.speedMps, 'speed') +
      finiteNonNegative(waypoint.hoverSeconds, 'hover');
  }

  const returnDistance = geodesicDistanceMeters(last, home);
  routeDistanceMeters += returnDistance;
  routeDurationSeconds += returnDistance / finitePositive(last.speedMps, 'return speed');

  return {
    centroidLatitude: roundedCoordinate((south + north) / 2),
    centroidLongitude: roundedCoordinate((west + east) / 2),
    routeBounds: {
      east: roundedCoordinate(east),
      north: roundedCoordinate(north),
      south: roundedCoordinate(south),
      west: roundedCoordinate(west),
    },
    routeDistanceMeters,
    routeDurationSeconds,
    waypointCount: waypoints.length,
  };
}
