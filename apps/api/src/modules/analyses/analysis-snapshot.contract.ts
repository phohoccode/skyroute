import type { RouteCalculationResponse } from '@api/modules/flight-plans/dto/route-calculation.response';
import type { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';
import type { BatteryEffectiveSpecifications } from '@api/modules/user-drones/battery-effective-specifications';
import type { CustomDroneSpecs } from '@api/modules/user-drones/entities/user-drone.entity';

export const ANALYSIS_SNAPSHOT_VERSION = 'mvp-v1';
export const ANALYSIS_CONFIG_VERSION = 'mvp-v1';
export const ANALYSIS_EXECUTION_CAPABILITIES_VERSION = 'mvp-v1';
// Safety rules are introduced in M10. This explicit value prevents a fabricated rule version.
export const ANALYSIS_RULE_VERSION_UNASSIGNED = 'mvp-unassigned';

export type AnalysisRouteWaypointSnapshot = Readonly<{
  altitudeMeters: number;
  hoverSeconds: number;
  latitude: number;
  longitude: number;
  order: number;
  speedMps: number;
  type: WaypointType;
}>;

export type AnalysisDroneSnapshot = Readonly<{
  customSpecs: CustomDroneSpecs | null;
  displayName: string;
  droneModel: Readonly<{
    id: string;
    manufacturer: string;
    modelName: string;
    version: number;
  }> | null;
  effectiveSpecifications: Readonly<{
    cruiseSpeedMps: number;
    maxSpeedMps: number;
    maxWindSpeedMps: number;
    nominalFlightMinutes: number;
    source: 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';
    weightKg: number;
  }>;
  id: string;
  source: 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';
}>;

export type AnalysisBatterySnapshot = Readonly<{
  effectiveSpecifications: BatteryEffectiveSpecifications;
  healthPercent: number;
  id: string;
  nominalCapacityMilliampHours: number;
}>;

export type AnalysisInputSnapshot = Readonly<{
  analysisConfig: Readonly<{
    ruleVersion: typeof ANALYSIS_RULE_VERSION_UNASSIGNED;
    version: typeof ANALYSIS_CONFIG_VERSION;
  }>;
  battery: AnalysisBatterySnapshot;
  calculation: RouteCalculationResponse;
  drone: AnalysisDroneSnapshot;
  route: Readonly<{
    flightPlanId: string;
    reservePercent: number;
    routeVersion: number;
    scheduledAt: string;
    waypoints: readonly AnalysisRouteWaypointSnapshot[];
  }>;
  snapshotVersion: typeof ANALYSIS_SNAPSHOT_VERSION;
}>;

export type AnalysisExecutionCapabilities = Readonly<{
  batteryPrediction: 'NOT_IMPLEMENTED';
  restrictedZones: 'NOT_IMPLEMENTED';
  routeCalculation: 'AVAILABLE';
  safetyEvaluation: 'NOT_IMPLEMENTED';
  terrain: 'NOT_IMPLEMENTED';
  version: typeof ANALYSIS_EXECUTION_CAPABILITIES_VERSION;
  weather: 'NOT_IMPLEMENTED';
}>;

export type RiskFindingLocationMetadata = Readonly<{
  waypointOrder?: number;
}>;

export type RiskFindingSourceMetadata = Readonly<{
  dataVersion?: string;
  providerName?: string;
  providerVersion?: string;
}>;

export type ProviderCoverageMetadata = Readonly<{
  areaDescription?: string;
  coordinateCount?: number;
  radiusMeters?: number;
}>;

export type ProviderQualityMetadata = Readonly<{
  confidence?: number;
  flags?: readonly string[];
}>;
