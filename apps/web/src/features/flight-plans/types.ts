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
  sourceTemplateId?: string | null;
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
  page: number;
  pageSize: number;
  search?: string;
  status?: FlightPlanStatus;
}>;

export type FlightPlanListPage = Readonly<{
  items: readonly FlightPlanListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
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

export type FlightPlanReport = Readonly<{
  analysis: Readonly<{
    completedAt: string | null;
    confidenceLevel: string | null;
    confidenceReasons: readonly string[];
    confidenceScore: number | null;
    id: string;
    isLatestApplicable: boolean;
    isOutdated: boolean;
    ruleSetVersion: string | null;
    safetyScore: number | null;
    safetyStatus: string | null;
  }> | null;
  disclaimers: readonly string[];
  findings: readonly Readonly<{
    actionTarget: Readonly<{
      segmentIndex?: number;
      timelineKey?: string;
      waypointOrder?: number;
    }> | null;
    code: string;
    isBlocker: boolean;
    location: Readonly<{
      segmentIndex?: number;
      timelineKey?: string;
      waypointOrder?: number;
    }> | null;
    message: string;
    recommendation: string | null;
    reasonCode: string;
    severity: string;
    source: string | null;
  }>[];
  plan: Readonly<{
    batteryName: string;
    id: string;
    name: string;
    readyAt: string | null;
    routeVersion: number;
    scheduledAt: string;
    status: FlightPlanStatus;
    userDroneName: string;
  }>;
  providers: readonly Readonly<{
    expiresAt: string | null;
    fetchedAt: string | null;
    forecastAt: string | null;
    freshnessStatus: string;
    name: string;
    type: string;
    version: string | null;
  }>[];
  readyEligibility: Readonly<{ eligible: boolean; reasons: readonly string[] }>;
}>;

export type MarkFlightPlanReadyInput = Readonly<{
  analysisId: string;
  expectedInputHash?: string;
  expectedRouteVersion: number;
}>;

export type RouteCalculationPoint = Readonly<{
  altitudeMeters: number;
  latitude: number;
  longitude: number;
  order: number;
  type: WaypointType;
}>;

export type RouteCalculation = Readonly<{
  calculationVersion: 'mvp-v1';
  diagnostics: readonly Readonly<{
    code: 'SELF_INTERSECTION' | 'ZERO_LENGTH_SEGMENT';
    message: string;
    segmentIndices: readonly number[];
  }>[];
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
  segments: readonly Readonly<{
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
  }>[];
  timeline: readonly Readonly<{
    arrivalElapsedSeconds: number;
    cumulativeDistanceMeters: number;
    departureElapsedSeconds: number;
    eventType: 'MISSION_START' | 'RETURN_HOME' | 'WAYPOINT_ARRIVAL' | 'WAYPOINT_DEPARTURE';
    hoverSeconds: number;
    point: RouteCalculationPoint;
  }>[];
}>;
