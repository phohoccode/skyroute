import type { UserDrone } from '@web/features/drones/types';
import type { FlightPlanTemplate } from '@web/features/flight-plan-templates/types';

import type { FlightPlan, WaypointType } from '../types';
import {
  FLIGHT_PLAN_RESERVE_PERCENT,
  formatDateTimeForInput,
  type FlightPlanFormValues,
} from '../validation/flight-plan-schemas';

type RoutePointValues = FlightPlanFormValues['waypoints'][number];

let nextRouteClientId = 0;

export function createFlightPlanRoutePoint(
  type: WaypointType,
  longitude: number,
  latitude: number,
): RoutePointValues {
  nextRouteClientId += 1;
  return {
    altitudeMeters: 0,
    clientId: `route-point-${nextRouteClientId}`,
    hoverSeconds: 0,
    latitude,
    longitude,
    speedMps: 1,
    type,
  };
}

export function createEmptyFlightPlanFormValues(): FlightPlanFormValues {
  return {
    batteryId: '',
    name: '',
    reservePercent: FLIGHT_PLAN_RESERVE_PERCENT.default,
    scheduledAt: formatDateTimeForInput(new Date().toISOString()),
    userDroneId: '',
    waypoints: [],
  };
}

export function createFlightPlanFormValues(plan: FlightPlan): FlightPlanFormValues {
  return {
    batteryId: plan.batteryId,
    name: plan.name,
    reservePercent: Number(plan.reservePercent),
    scheduledAt: formatDateTimeForInput(plan.scheduledAt),
    userDroneId: plan.userDroneId,
    waypoints: plan.waypoints.map((waypoint) => ({
      ...createFlightPlanRoutePoint(waypoint.type, waypoint.longitude, waypoint.latitude),
      altitudeMeters: Number(waypoint.altitudeMeters),
      hoverSeconds: Number(waypoint.hoverSeconds),
      speedMps: Number(waypoint.speedMps),
    })),
  };
}

export function createFlightPlanTemplateFormValues(
  template: FlightPlanTemplate,
): FlightPlanFormValues {
  const empty = createEmptyFlightPlanFormValues();
  return {
    ...empty,
    name: template.name,
    reservePercent: Number(template.reservePercent),
    waypoints: template.waypoints.map((waypoint) => ({
      ...createFlightPlanRoutePoint(waypoint.type, waypoint.longitude, waypoint.latitude),
      altitudeMeters: Number(waypoint.altitudeMeters),
      hoverSeconds: Number(waypoint.hoverSeconds),
      speedMps: Number(waypoint.speedMps),
    })),
  };
}

export function getFlightPlanSpeedSpecification(
  drone: UserDrone | undefined,
): Readonly<{ maximumSpeedMps: number }> | undefined {
  if (drone === undefined) return undefined;
  if (drone.configuration.type === 'STANDARD') {
    return { maximumSpeedMps: Number(drone.configuration.droneModel.maxSpeedMps) };
  }
  return { maximumSpeedMps: drone.configuration.specs.maxSpeedMps };
}
