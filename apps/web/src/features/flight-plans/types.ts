import type { Battery, UserDrone } from '@web/features/drones/types';

export const flightPlanStatuses = [
  'DRAFT',
  'ANALYZING',
  'ANALYZED',
  'ANALYSIS_FAILED',
  'READY',
  'COMPLETED',
  'CANCELLED',
] as const;

export type FlightPlanStatus = (typeof flightPlanStatuses)[number];
export type WaypointType = 'HOME' | 'WAYPOINT';

export type FlightPlanWaypoint = Readonly<{
  altitudeMeters: string;
  hoverSeconds: string;
  id: string;
  latitude: number;
  longitude: number;
  order: number;
  speedMps: string;
  type: WaypointType;
}>;

export type FlightPlan = Readonly<{
  archived: boolean;
  batteryId: string;
  batteryName: string;
  createdAt: string;
  id: string;
  name: string;
  reservePercent: string;
  routeComplete: boolean;
  routeVersion: number;
  scheduledAt: string;
  status: FlightPlanStatus;
  updatedAt: string;
  userDroneId: string;
  userDroneName: string;
  waypoints: readonly FlightPlanWaypoint[];
}>;

export type FlightPlanListItem = Omit<FlightPlan, 'waypoints'>;

export type FlightPlanListFilter = Readonly<{
  search?: string;
  status?: FlightPlanStatus;
}>;

export type FlightPlanMetadataInput = Readonly<{
  batteryId: string;
  expectedRouteVersion?: number;
  name: string;
  reservePercent: number;
  scheduledAt: string;
  userDroneId: string;
}>;

export type RouteWaypointInput = Readonly<{
  altitudeMeters: number;
  hoverSeconds: number;
  latitude: number;
  longitude: number;
  order: number;
  speedMps: number;
  type: WaypointType;
}>;

export type FlightPlanRouteInput = Readonly<{
  expectedRouteVersion: number;
  waypoints: readonly RouteWaypointInput[];
}>;

export type FlightPlanReferenceData = Readonly<{
  batteries: readonly Battery[];
  drones: readonly UserDrone[];
}>;
