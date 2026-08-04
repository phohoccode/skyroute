import type { RequestWithSession } from '@web/features/auth/api/api-client';

export type AnalysisState = Readonly<{
  analysisId: string;
  completedAt: string | null;
  createdAt: string;
  failure: Readonly<{
    code: string;
    message: string;
    retryable: boolean;
    stage: string;
  }> | null;
  flightPlanId: string;
  lifecycleVersion: number;
  outdated: boolean;
  progressPercent: number;
  progressStage: string;
  retryable?: boolean;
  routeVersion: number;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  updatedAt: string;
}>;

export type AnalysisSubmission = Readonly<{
  id: string;
  status: AnalysisState['status'];
}>;

export type LatestAnalyses = Readonly<{
  currentCompleted: AnalysisState | null;
  latestAttempt: AnalysisState | null;
  latestCompleted: AnalysisState | null;
}>;

export type RestrictedZoneAnalysisZone = Readonly<{
  affectedSegmentIndexes: readonly number[];
  dataQuality: 'DEMO' | 'UNKNOWN';
  description: string | null;
  findings: readonly Readonly<{
    code: string;
    distanceMeters: number | null;
    isBlocker: boolean;
    key: string;
    location: Readonly<{ latitude: number; longitude: number }> | null;
    recommendation: string | null;
    relationship: 'INTERSECTION' | 'PROXIMITY';
    segment: Readonly<{
      fromWaypointOrder: number;
      fromWaypointType: string;
      index: number;
      isReturnHome: boolean;
      toWaypointOrder: number;
      toWaypointType: string;
    }> | null;
    severity: string;
  }>[];
  freshness: Readonly<{ fetchedAt: string; importedAt: string; sourceIssuedAt: string | null }>;
  geometry: Readonly<{
    coordinates: readonly (readonly (readonly (readonly [number, number])[])[])[];
    type: 'MultiPolygon';
  }>;
  id: string;
  name: string;
  severity: string;
  source: Readonly<{ name: string; reference: string | null; version: number; zoneId: string }>;
  type: 'PROHIBITED' | 'WARNING';
  validity: Readonly<{ from: string; until: string | null }>;
}>;

export type RestrictedZoneAnalysis = Readonly<{
  analysisId: string;
  provider: Readonly<{
    freshness: 'FRESH' | 'STALE' | 'EXPIRED' | 'UNKNOWN' | null;
    state: 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
  }>;
  scheduledAt: string;
  zones: readonly RestrictedZoneAnalysisZone[];
}>;

export type WeatherSampleStatus =
  'SUCCESS' | 'FAILED' | 'STALE_FALLBACK' | 'UNSUPPORTED' | 'MISSING_FIELDS';

export type WeatherAnalysis = Readonly<{
  analysisId: string;
  outdated: boolean;
  refresh: Readonly<{ eligible: boolean }>;
  routeVersion: number;
  provider: Readonly<{
    attribution: Readonly<{ licenseUrl: string | null; required: boolean }>;
    confidence: number | null;
    confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE' | null;
    confidenceReasons: readonly string[];
    effectiveWindLimitMps: number;
    coverage: Readonly<{
      failedSampleCount: number;
      minimumRatio: number | null;
      sampleCount: number;
      staleSampleCount: number;
      successSampleCount: number;
      usableSampleCount: number;
      usableSampleRatio: number | null;
    }>;
    freshness: 'FRESH' | 'STALE' | 'EXPIRED' | 'UNKNOWN' | null;
    name: string | null;
    rulesVersion: string | null;
    samplingStrategyVersion: string | null;
    state: 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
    status: 'SUCCEEDED' | 'PARTIAL' | 'FAILED' | null;
  }>;
  findings: readonly Readonly<{
    code: string;
    isBlocker: boolean;
    measuredValue: number | string | null;
    message: string;
    recommendation: string | null;
    sampleKey: string | null;
    severity: string;
    threshold: number | null;
  }>[];
  samples: readonly Readonly<{
    cacheHit: boolean;
    condition: string | null;
    expiresAt: string | null;
    failureCode: string | null;
    forecastAt: string | null;
    fetchedAt: string | null;
    freshness: 'FRESH' | 'STALE_FALLBACK' | 'UNAVAILABLE';
    latitude: number | null;
    longitude: number | null;
    precipitationAmountMillimeters: number | null;
    precipitationProbabilityPercent: number | null;
    sampleKey: string;
    sampleType: 'HOME' | 'SEGMENT_MIDPOINT' | 'WAYPOINT';
    segmentIndex: number | null;
    staleAgeSeconds: number | null;
    status: WeatherSampleStatus;
    targetAt: string;
    temperatureCelsius: number | null;
    visibilityMeters: number | null;
    waypointOrder: number | null;
    windDirectionDegrees: number | null;
    windGustMetersPerSecond: number | null;
    windSpeedMetersPerSecond: number | null;
  }>[];
}>;

export type TerrainAnalysis = Readonly<{
  analysisId: string;
  disclaimerCodes: readonly string[];
  findings: readonly Readonly<{
    code: string;
    measuredValue: number | null;
    message: string;
    recommendation: string | null;
    sampleKey: string | null;
    severity: string;
    threshold: number | null;
  }>[];
  gaps: readonly Readonly<{ endDistanceMeters: number; startDistanceMeters: number }>[];
  outdated: boolean;
  provider: Readonly<{
    attribution: Readonly<{
      licenseUrl: string | null;
      required: boolean;
      sourceUrl: string | null;
    }>;
    coverage: Readonly<{
      coveredDistanceMeters: number;
      longestMissingGapMeters: number;
      missingDistanceMeters: number;
      ratio: number;
      requestedSampleCount: number;
      successfulSampleCount: number;
    }>;
    freshness: 'FRESH' | 'STALE' | 'EXPIRED' | 'UNKNOWN' | null;
    horizontalResolutionMeters: number | null;
    name: string | null;
    samplingStrategyVersion: string | null;
    sourceDataset: string | null;
    state: 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
    status: 'FAILED' | 'PARTIAL' | 'SUCCEEDED' | null;
    verticalDatum: string | null;
  }>;
  routeVersion: number;
  samples: readonly Readonly<{
    clearanceMeters: number | null;
    cumulativeDistanceMeters: number;
    latitude: number;
    longitude: number;
    occurrenceType: string;
    plannedAltitudeMeters: number | null;
    sampleKey: string;
    segmentIndex: number;
    segmentType: string;
    status: string;
    terrainElevationMeters: number | null;
  }>[];
  summary: Readonly<{
    maximumElevationDeltaMeters: number | null;
    maximumTerrainElevationMeters: number | null;
    minimumClearanceMeters: number | null;
  }>;
}>;

export type BatteryAnalysis = Readonly<{
  analysisId: string;
  estimate: Readonly<{
    assumptions: readonly string[];
    basisType: string;
    confidence: Readonly<{
      components: Readonly<Record<string, number | null>>;
      level: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';
      reasons: readonly string[];
      score: number | null;
      version: string;
    }>;
    distributionStrategyVersion: string;
    factorBreakdown: Readonly<Record<string, unknown>>;
    factorConfigHash: string;
    factorConfigVersion: string;
    formulaVersion: string;
    nominalCapacityMilliampHours: number | null;
    nominalFlightTimeSeconds: number | null;
    reasonCodes: readonly string[];
    reserve: Readonly<{
      capacityBreachTimelineKey: string | null;
      expectedMarginPercent: number | null;
      expectedPasses: boolean | null;
      firstBreachTimelineKey: string | null;
      percent: number;
      policyVersion: string;
      thresholdPercent: number;
      upperMarginPercent: number | null;
      upperPasses: boolean | null;
    }>;
    scenarios: Readonly<{
      expected: Readonly<{
        consumptionPercent: number | null;
        finalRemainingPercent: number | null;
      }>;
      lower: Readonly<{ consumptionPercent: number | null; finalRemainingPercent: number | null }>;
      upper: Readonly<{ consumptionPercent: number | null; finalRemainingPercent: number | null }>;
    }>;
    totalMissionSeconds: number;
    usableCapacityMilliampHours: number | null;
    usableFlightTimeSeconds: number | null;
  }> | null;
  findings: readonly Readonly<{
    code: string;
    isBlocker: boolean;
    message: string;
    recommendation: string | null;
    severity: string;
    timelineKey: string | null;
  }>[];
  outdated: boolean;
  routeVersion: number;
  status: AnalysisState['status'];
  timeline: readonly Readonly<{
    cumulativeDistanceMeters: number;
    cumulativeElapsedSeconds: number;
    eventOrder: number;
    eventType: string;
    expectedCumulativeConsumptionPercent: number;
    expectedRemainingMilliampHours: number | null;
    expectedRemainingPercent: number;
    expectedReserveMarginPercent: number;
    latitude: number | null;
    longitude: number | null;
    lowerRemainingMilliampHours: number | null;
    lowerCumulativeConsumptionPercent: number;
    lowerRemainingPercent: number;
    segmentIndex: number | null;
    segmentType: 'OUTBOUND' | 'RETURN_HOME' | null;
    timelineKey: string;
    upperRemainingMilliampHours: number | null;
    upperCumulativeConsumptionPercent: number;
    upperRemainingPercent: number;
    upperReserveMarginPercent: number;
    waypointOrder: number | null;
    waypointType: string | null;
  }>[];
}>;

export const analysisQueryKeys = {
  latestForPlan: (flightPlanId: string) =>
    ['flight-plans', flightPlanId, 'analyses', 'latest'] as const,
  restrictedZones: (analysisId: string | null) =>
    ['analysis', 'restricted-zones', analysisId] as const,
  battery: (analysisId: string) => ['analysis', 'battery', analysisId] as const,
  weather: (analysisId: string) => ['analysis', 'weather', analysisId] as const,
  terrain: (analysisId: string) => ['analysis', 'terrain', analysisId] as const,
};

export function getLatestAnalyses(
  request: RequestWithSession,
  flightPlanId: string,
): Promise<LatestAnalyses> {
  return request<LatestAnalyses>(`/flight-plans/${flightPlanId}/analyses/latest`);
}

export function getAnalysis(request: RequestWithSession, id: string): Promise<AnalysisState> {
  return request<AnalysisState>(`/analyses/${id}`);
}

export function getRestrictedZones(
  request: RequestWithSession,
  id: string,
): Promise<RestrictedZoneAnalysis> {
  return request<RestrictedZoneAnalysis>(`/analyses/${id}/restricted-zones`);
}

export function getAnalysisWeather(
  request: RequestWithSession,
  id: string,
): Promise<WeatherAnalysis> {
  return request<WeatherAnalysis>(`/analyses/${id}/weather`);
}

export function getAnalysisTerrain(
  request: RequestWithSession,
  id: string,
): Promise<TerrainAnalysis> {
  return request<TerrainAnalysis>(`/analyses/${id}/terrain`);
}

export function getAnalysisBattery(
  request: RequestWithSession,
  id: string,
): Promise<BatteryAnalysis> {
  return request<BatteryAnalysis>(`/analyses/${id}/battery`);
}

export function refreshAnalysisWeather(
  request: RequestWithSession,
  id: string,
): Promise<AnalysisSubmission> {
  return request<AnalysisSubmission>(`/analyses/${id}/weather/refresh`, { method: 'POST' });
}

export function submitAnalysis(
  request: RequestWithSession,
  flightPlanId: string,
  expectedRouteVersion: number,
): Promise<AnalysisSubmission> {
  return request<AnalysisSubmission>(`/flight-plans/${flightPlanId}/analyses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRouteVersion }),
  });
}

export function retryAnalysis(
  request: RequestWithSession,
  id: string,
): Promise<AnalysisSubmission> {
  return request<AnalysisSubmission>(`/analyses/${id}/retry`, { method: 'POST' });
}
