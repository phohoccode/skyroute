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
  nominalCapacityMilliampHours: number | null;
}>;

export type AnalysisInputSnapshot = Readonly<{
  analysisConfig: Readonly<{
    confidencePolicyVersion?: string;
    ruleSetHash?: string;
    ruleSetId?: string;
    ruleSetEffectiveFrom?: string;
    ruleSetEffectiveUntil?: string | null;
    ruleVersion: string;
    scoreFormulaVersion?: string;
    statusPolicyVersion?: string;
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
  batteryPrediction: 'AVAILABLE' | 'NOT_IMPLEMENTED';
  restrictedZones: 'AVAILABLE' | 'NOT_IMPLEMENTED';
  routeCalculation: 'AVAILABLE';
  safetyEvaluation: 'AVAILABLE' | 'NOT_IMPLEMENTED';
  terrain: 'AVAILABLE' | 'NOT_IMPLEMENTED';
  version: typeof ANALYSIS_EXECUTION_CAPABILITIES_VERSION;
  weather: 'AVAILABLE' | 'NOT_IMPLEMENTED';
}>;

export type RiskFindingLocationMetadata = Readonly<{
  fromWaypointOrder?: number;
  fromWaypointType?: WaypointType;
  intersectionGeometryType?: string | null;
  locationKind?:
    'INTERSECTION_FIRST_COORDINATE' | 'SEGMENT_MIDPOINT' | 'WEATHER_SAMPLE' | 'BATTERY_TIMELINE';
  segmentIndex?: number;
  timelineKey?: string;
  toWaypointOrder?: number;
  toWaypointType?: WaypointType;
  waypointOrder?: number;
}>;

export type RiskFindingSourceMetadata = Readonly<{
  dataVersion?: string;
  providerName?: string;
  providerVersion?: string;
  restrictedZone?: Readonly<{
    evaluatedAt: string;
    findingMetadataVersion: string;
    geometryHash?: string;
    scheduledAt: string;
    sourceIssuedAt: string | null;
    sourceName: string;
    sourceReference: string | null;
    sourceVersion: number;
    sourceZoneId: string;
    validFrom: string;
    validUntil: string | null;
    zoneId: string;
    zoneName: string;
    zoneSeverity: string;
    zoneType: string;
  }>;
  weather?: Readonly<{
    cacheStatus: 'FRESH' | 'STALE_FALLBACK';
    conditionValue: number | string | null;
    evaluatedAt: string;
    forecastAt: string | null;
    rulesVersion: string;
    sampleKey: string;
    targetAt: string;
    threshold: number | null;
  }>;
  thresholdMeters?: number;
  terrain?: Readonly<{
    calculationVersion: string;
    coverageRatio?: number;
    horizontalResolutionMeters?: number | null;
    sampleKey?: string;
    sourceDataset?: string | null;
    verticalDatum?: string;
  }>;
  battery?: Readonly<{
    confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';
    confidenceScore: number | null;
    factorConfigVersion: string;
    formulaVersion: string;
    reserveMargin: number | null;
    reservePercent: number;
    timelineKey: string;
    upperConsumptionFraction: number | null;
    upperRemainingFraction: number | null;
  }>;
}>;

export type ProviderCoverageMetadata = Readonly<{
  areaDescription?: string;
  candidateCount?: number;
  coordinateCount?: number;
  evaluatedAt?: string;
  intersectedCount?: number;
  nearbyCount?: number;
  radiusMeters?: number;
  scheduledAt?: string;
  cacheHitCount?: number;
  cacheMissCount?: number;
  homeAvailable?: boolean;
  minimumCoverageRatio?: number;
  sampleCount?: number;
  sampleStatusCounts?: Readonly<Record<string, number>>;
  status?: 'SUCCEEDED' | 'PARTIAL' | 'FAILED';
  coveredDistanceMeters?: number;
  longestMissingGapMeters?: number;
  maximumElevationDeltaMeters?: number | null;
  maximumTerrainElevationMeters?: number | null;
  missingDistanceMeters?: number;
  minimumClearanceMeters?: number | null;
  requestedSampleCount?: number;
  successfulSampleCount?: number;
  usableSampleCount?: number;
  usableSampleRatio?: number;
  validForScheduledAt?: boolean;
  zoneCountConsidered?: number;
}>;

export type ProviderQualityMetadata = Readonly<{
  confidence?: number;
  confidenceLevel?: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';
  confidenceReasons?: readonly string[];
  flags?: readonly string[];
  importedAt?: string;
  sourceIssuedAt?: string | null;
  attributionRequired?: boolean;
  cacheRetrievedAt?: string;
  fieldsAvailable?: readonly string[];
  earliestForecastAt?: string;
  expiresAtSource?: 'SYSTEM_POLICY';
  forecastLeadSeconds?: number;
  latestForecastAt?: string;
  selectionOffsetMinutes?: number;
  strategyVersion?: string;
  samplingStrategyVersion?: string;
  normalizedSchemaVersion?: string;
  sourceLicenseUrl?: string | null;
  sourceQuality?: 'DEMO' | 'UNKNOWN' | 'PROVIDER_FORECAST';
  sourceUrl?: string | null;
  staleFallbackCount?: number;
  rulesVersion?: string;
  terrainCalculationVersion?: string;
  verticalDatum?: string;
  horizontalResolutionMeters?: number | null;
  sourceDataset?: string | null;
}>;
