import type { AnalysisInputSnapshot } from '@api/modules/analyses/analysis-snapshot.contract';
import type { SAFETY_FINDING_CODES } from '@api/modules/analyses/finding-code.catalog';
import type { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

export type BatteryEstimationBasisType =
  'CAPACITY_AND_FLIGHT_TIME' | 'NOMINAL_FLIGHT_TIME' | 'UNAVAILABLE';

export type BatteryFactorStatus = 'applied' | 'neutral' | 'partial' | 'unavailable';
export type BatteryWeatherCoverageStatus = 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
export type BatteryWeatherFreshnessStatus = 'FRESH' | 'STALE' | 'UNAVAILABLE';

export type BatteryWeatherSample = Readonly<{
  durationSeconds: number;
  gustMetersPerSecond: number | null;
  segmentIndex: number | null;
  sustainedWindMetersPerSecond: number | null;
  temperatureCelsius: number | null;
}>;

export type BatteryWeatherInput = Readonly<{
  coverageStatus: BatteryWeatherCoverageStatus;
  freshnessStatus: BatteryWeatherFreshnessStatus;
  confidenceScore?: number | null;
  samples: readonly BatteryWeatherSample[];
  sourceAnalysisId: string;
}>;

export type BatteryPayloadInput = Readonly<{
  massGrams: number | null;
  referencePayloadGrams: number | null;
}>;

export type BatteryEstimationInput = Readonly<{
  analysisId: string;
  inputSnapshot: AnalysisInputSnapshot;
  payload: BatteryPayloadInput | null;
  weather: BatteryWeatherInput | null;
}>;

export type BatteryConsumptionScenario = Readonly<{
  combinedMultiplier: number;
  consumedMilliampHours: number | null;
  consumptionFraction: number;
  consumptionPercent: number;
  remainingFraction: number;
  remainingMilliampHours: number | null;
  remainingPercent: number;
}>;

export type BatteryTimelineEventType =
  | 'MISSION_START'
  | 'WAYPOINT_ARRIVAL'
  | 'WAYPOINT_HOVER_COMPLETE'
  | 'RETURN_HOME_START'
  | 'RETURN_HOME_COMPLETE'
  | 'MISSION_COMPLETE';

export type BatteryTimelinePoint = Readonly<{
  cumulativeDistanceMeters: number;
  cumulativeElapsedSeconds: number;
  eventOrder: number;
  eventType: BatteryTimelineEventType;
  latitude: number | null;
  longitude: number | null;
  lowerCumulativeConsumptionFraction: number;
  lowerRemainingFraction: number;
  lowerRemainingMilliampHours: number | null;
  segmentIndex: number | null;
  segmentType: 'OUTBOUND' | 'RETURN_HOME' | null;
  timelineKey: string;
  upperCumulativeConsumptionFraction: number;
  upperRemainingFraction: number;
  upperRemainingMilliampHours: number | null;
  waypointOrder: number | null;
  waypointType: WaypointType | null;
  expectedCumulativeConsumptionFraction: number;
  expectedRemainingFraction: number;
  expectedRemainingMilliampHours: number | null;
}>;

export type BatteryFactorResult<TSourceInputs> = Readonly<{
  assumptions: readonly string[];
  expectedMultiplier: number;
  lowerMultiplier: number;
  reasonCodes: readonly string[];
  sourceInputs: TSourceInputs;
  status: BatteryFactorStatus;
  upperMultiplier: number;
}>;

export type BatteryConsumptionEstimate = Readonly<{
  assumptions: readonly string[];
  base: Readonly<{
    baseConsumptionFraction: number | null;
    basisType: BatteryEstimationBasisType;
    healthPercent: number;
    nominalCapacityMilliampHours: number | null;
    nominalFlightTimeSeconds: number | null;
    returnHomeSeconds: number;
    totalMissionSeconds: number;
    travelSeconds: number;
    usableCapacityMilliampHours: number | null;
    usableFlightTimeSeconds: number | null;
    hoverSeconds: number;
  }>;
  confidenceInputs: Readonly<{
    climbDataAvailable: boolean;
    factorCapApplied: boolean;
    payloadKnown: boolean;
    temperatureCoverage: BatteryWeatherCoverageStatus;
    weatherCoverage: BatteryWeatherCoverageStatus;
    weatherFreshness: BatteryWeatherFreshnessStatus;
    weatherConfidenceScore: number | null;
    routeTimelineComplete: boolean;
  }>;
  factors: Readonly<{
    climb: BatteryFactorResult<
      Readonly<{
        maximumClimbRateMps: number | null;
        segmentCount: number;
        totalPositiveGainMeters: number;
      }>
    >;
    payload: BatteryFactorResult<
      Readonly<{
        massGrams: number | null;
        referencePayloadGrams: number | null;
      }>
    >;
    temperature: BatteryFactorResult<
      Readonly<{
        availableSampleCount: number;
        weightedTemperatureCelsius: number | null;
        worstTemperatureCelsius: number | null;
      }>
    >;
    wind: BatteryFactorResult<
      Readonly<{
        availableGustSampleCount: number;
        availableSustainedSampleCount: number;
        weightedSustainedWindMps: number | null;
        worstGustMps: number | null;
        worstSustainedWindMps: number | null;
      }>
    >;
  }>;
  metadata: Readonly<{
    distributionStrategyVersion: string;
    factorConfigHash: string;
    factorConfigVersion: string;
    formulaVersion: string;
    inputSnapshotVersion: string;
    missingInputPolicies: readonly string[];
    units: Readonly<{
      altitudeGain: 'meters';
      capacity: 'mAh';
      consumption: 'fraction';
      payload: 'grams';
      temperature: 'celsius';
      time: 'seconds';
      wind: 'm/s';
    }>;
  }>;
  reasonCodes: readonly string[];
  blockers: readonly Readonly<{
    code:
      | typeof SAFETY_FINDING_CODES.BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY
      | typeof SAFETY_FINDING_CODES.BATTERY_RETURN_RESERVE_NOT_MET;
    message: string;
    recommendation: string;
    timelineKey: string;
  }>[];
  confidence: Readonly<{
    level: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';
    reasons: readonly string[];
    score: number | null;
    version: string;
    components: Readonly<Record<string, number | null>>;
  }>;
  reserve: Readonly<{
    defaultPercent: number;
    policyVersion: string;
    thresholdFraction: number;
    thresholdPercent: number;
    expectedFinalMargin: number | null;
    upperFinalMargin: number | null;
    expectedPasses: boolean | null;
    upperPasses: boolean | null;
    capacityBreachTimelineKey: string | null;
    firstBreachTimelineKey: string | null;
  }>;
  scenarios: Readonly<{
    expected: BatteryConsumptionScenario;
    lower: BatteryConsumptionScenario;
    upper: BatteryConsumptionScenario;
  }> | null;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  timeline: readonly BatteryTimelinePoint[];
}>;
