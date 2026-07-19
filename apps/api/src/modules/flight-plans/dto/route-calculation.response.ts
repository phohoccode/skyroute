import type { WaypointType } from '../entities/flight-plan.enums';

export const ROUTE_CALCULATION_VERSION = 'mvp-v1';

export type RouteCalculationPoint = Readonly<{
  altitudeMeters: number;
  latitude: number;
  longitude: number;
  order: number;
  type: WaypointType;
}>;

export type RouteCalculationSegment = Readonly<{
  cumulativeDistanceMeters: number;
  cumulativeElapsedSeconds: number;
  distanceMeters: number;
  from: RouteCalculationPoint;
  index: number;
  speedMps: number;
  speedSource: 'DESTINATION_WAYPOINT' | 'LAST_WAYPOINT';
  to: RouteCalculationPoint;
  travelSeconds: number;
  type: 'OUTBOUND' | 'RETURN_HOME';
}>;

export type RouteTimelineEvent = Readonly<{
  cumulativeDistanceMeters: number;
  departureElapsedSeconds: number;
  eventType: 'MISSION_START' | 'RETURN_HOME' | 'WAYPOINT_ARRIVAL' | 'WAYPOINT_DEPARTURE';
  hoverSeconds: number;
  point: RouteCalculationPoint;
  arrivalElapsedSeconds: number;
}>;

export type RouteCalculationDiagnostic = Readonly<{
  code: 'SELF_INTERSECTION' | 'ZERO_LENGTH_SEGMENT';
  message: string;
  segmentIndices: readonly number[];
}>;

export type RouteCalculationResponse = Readonly<{
  calculationVersion: typeof ROUTE_CALCULATION_VERSION;
  diagnostics: readonly RouteCalculationDiagnostic[];
  kpis: Readonly<{
    outboundDistanceMeters: number;
    outboundTravelSeconds: number;
    returnDistanceMeters: number;
    returnSpeedMps: number;
    returnTravelSeconds: number;
    reserveTimeSeconds: null;
    segmentCount: number;
    totalDistanceMeters: number;
    totalHoverSeconds: number;
    totalMissionSeconds: number;
    totalTravelSeconds: number;
    waypointCount: number;
  }>;
  routeVersion: number;
  segments: readonly RouteCalculationSegment[];
  timeline: readonly RouteTimelineEvent[];
}>;
