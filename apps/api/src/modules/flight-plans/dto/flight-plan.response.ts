import type { FlightPlan } from '../entities/flight-plan.entity';
import { WaypointType, type FlightPlanStatus } from '../entities/flight-plan.enums';

export type WaypointResponse = Readonly<{
  altitudeMeters: string;
  hoverSeconds: string;
  id: string;
  latitude: number;
  longitude: number;
  order: number;
  speedMps: string;
  type: WaypointType;
}>;

export type FlightPlanListResponse = Readonly<{
  archived: boolean;
  batteryId: string;
  batteryName: string;
  createdAt: Date;
  id: string;
  name: string;
  reservePercent: string;
  sourceTemplateId: string | null;
  sourceTemplateVersionId: string | null;
  routeComplete: boolean;
  routeVersion: number;
  scheduledAt: Date;
  status: FlightPlanStatus;
  updatedAt: Date;
  userDroneId: string;
  userDroneName: string;
}>;

export type FlightPlanResponse = FlightPlanListResponse &
  Readonly<{
    waypoints: readonly WaypointResponse[];
  }>;

export function toFlightPlanListResponse(
  flightPlan: FlightPlan,
  routeComplete: boolean,
): FlightPlanListResponse {
  return {
    id: flightPlan.id,
    userDroneId: flightPlan.userDroneId,
    batteryId: flightPlan.batteryId,
    userDroneName: flightPlan.userDrone.displayName,
    batteryName: flightPlan.battery.name,
    name: flightPlan.name,
    status: flightPlan.status,
    scheduledAt: flightPlan.scheduledAt,
    reservePercent: flightPlan.reservePercent,
    sourceTemplateId: flightPlan.sourceTemplateId,
    sourceTemplateVersionId: flightPlan.sourceTemplateVersionId,
    routeVersion: flightPlan.routeVersion,
    routeComplete,
    archived: flightPlan.archivedAt !== null,
    createdAt: flightPlan.createdAt,
    updatedAt: flightPlan.updatedAt,
  };
}

export function toFlightPlanResponse(
  flightPlan: FlightPlan,
  waypoints: readonly WaypointResponse[],
): FlightPlanResponse {
  const routeComplete =
    waypoints.filter((waypoint) => waypoint.type === WaypointType.HOME && waypoint.order === 0)
      .length === 1 && waypoints.some((waypoint) => waypoint.type === WaypointType.WAYPOINT);

  return { ...toFlightPlanListResponse(flightPlan, routeComplete), waypoints };
}
