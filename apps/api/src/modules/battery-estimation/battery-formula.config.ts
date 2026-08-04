import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';

import { BatteryEstimationError } from './battery-estimation.errors';

export const BATTERY_FORMULA_VERSION = 'battery-formula-mvp-v1';
export const BATTERY_FACTOR_CONFIG_VERSION = 'battery-factor-config-mvp-v2';
export const BATTERY_DISTRIBUTION_STRATEGY_VERSION = 'duration-weighted-route-factor-mvp-v1';
export const BATTERY_RESERVE_POLICY_VERSION = 'battery-reserve-policy-mvp-v2';
export const BATTERY_CONFIDENCE_VERSION = 'battery-confidence-mvp-v1';

export type ConsumptionBandConfig = Readonly<{
  expectedMultiplier: number;
  lowerMultiplier: number;
  upperMultiplier: number;
}>;

export type WindFactorConfig = Readonly<{
  gustWeightPerMps: number;
  maximumFactor: number;
  missingGustUpperPenalty: number;
  missingWeatherUpperFactor: number;
  moderateThresholdMps: number;
  neutralThresholdMps: number;
  partialWeatherUpperFactor: number;
  staleWeatherUpperFactor: number;
  strongThresholdMps: number;
  sustainedWindWeightPerMps: number;
}>;

export type TemperatureFactorConfig = Readonly<{
  coldPenaltyPerDegree: number;
  hotPenaltyPerDegree: number;
  maximumFactor: number;
  missingTemperatureUpperFactor: number;
  neutralMaximumCelsius: number;
  neutralMinimumCelsius: number;
}>;

export type PayloadFactorConfig = Readonly<{
  maximumFactor: number;
  maximumPayloadRatio: number;
  referencePayloadGrams: number;
  unknownPayloadUpperFactor: number;
  weightPerPayloadRatio: number;
}>;

export type ClimbFactorConfig = Readonly<{
  climbRateWeightPerMps: number;
  maximumFactor: number;
  referencePositiveGainMeters: number;
  weightPerReferenceGain: number;
}>;

export type BatteryFormulaConfig = Readonly<{
  base: Readonly<{
    maximumMissionDurationSeconds: number;
    minimumUsableHealthPercent: number;
    numericalPrecisionDecimalPlaces: number;
    nominalConsumptionBasis: 'USABLE_NOMINAL_FLIGHT_TIME';
  }>;
  climb: ClimbFactorConfig;
  confidence: Readonly<{
    factorCapPenalty: number;
    missingCapacityPenalty: number;
    missingWeatherPenalty: number;
    partialWeatherPenalty: number;
    staleWeatherPenalty: number;
    unknownPayloadPenalty: number;
    weatherScorePenaltyRatio: number;
  }>;
  combinedMaximumFactor: number;
  factorConfigVersion: typeof BATTERY_FACTOR_CONFIG_VERSION;
  formulaVersion: typeof BATTERY_FORMULA_VERSION;
  payload: PayloadFactorConfig;
  reserve: Readonly<{
    defaultPercent: number;
    maximumPercent: number;
    minimumPercent: number;
    policyVersion: typeof BATTERY_RESERVE_POLICY_VERSION;
  }>;
  scenarioBands: ConsumptionBandConfig;
  temperature: TemperatureFactorConfig;
  wind: WindFactorConfig;
}>;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) deepFreeze(nested);
    Object.freeze(value);
  }

  return value;
}

function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      `${name} must be a finite number.`,
    );
  }
}

function requireNonNegative(value: number, name: string): void {
  requireFinite(value, name);
  if (value < 0) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      `${name} must not be negative.`,
    );
  }
}

export function validateBatteryFormulaConfig(config: BatteryFormulaConfig): BatteryFormulaConfig {
  const finiteValues: readonly [number, string][] = [
    [config.base.maximumMissionDurationSeconds, 'base.maximumMissionDurationSeconds'],
    [config.base.minimumUsableHealthPercent, 'base.minimumUsableHealthPercent'],
    [config.base.numericalPrecisionDecimalPlaces, 'base.numericalPrecisionDecimalPlaces'],
    [config.combinedMaximumFactor, 'combinedMaximumFactor'],
    [config.scenarioBands.lowerMultiplier, 'scenarioBands.lowerMultiplier'],
    [config.scenarioBands.expectedMultiplier, 'scenarioBands.expectedMultiplier'],
    [config.scenarioBands.upperMultiplier, 'scenarioBands.upperMultiplier'],
    [config.wind.neutralThresholdMps, 'wind.neutralThresholdMps'],
    [config.wind.moderateThresholdMps, 'wind.moderateThresholdMps'],
    [config.wind.strongThresholdMps, 'wind.strongThresholdMps'],
    [config.wind.maximumFactor, 'wind.maximumFactor'],
    [config.wind.sustainedWindWeightPerMps, 'wind.sustainedWindWeightPerMps'],
    [config.wind.gustWeightPerMps, 'wind.gustWeightPerMps'],
    [config.wind.missingGustUpperPenalty, 'wind.missingGustUpperPenalty'],
    [config.wind.missingWeatherUpperFactor, 'wind.missingWeatherUpperFactor'],
    [config.wind.partialWeatherUpperFactor, 'wind.partialWeatherUpperFactor'],
    [config.wind.staleWeatherUpperFactor, 'wind.staleWeatherUpperFactor'],
    [config.temperature.neutralMinimumCelsius, 'temperature.neutralMinimumCelsius'],
    [config.temperature.neutralMaximumCelsius, 'temperature.neutralMaximumCelsius'],
    [config.temperature.coldPenaltyPerDegree, 'temperature.coldPenaltyPerDegree'],
    [config.temperature.hotPenaltyPerDegree, 'temperature.hotPenaltyPerDegree'],
    [config.temperature.maximumFactor, 'temperature.maximumFactor'],
    [config.temperature.missingTemperatureUpperFactor, 'temperature.missingTemperatureUpperFactor'],
    [config.payload.referencePayloadGrams, 'payload.referencePayloadGrams'],
    [config.payload.maximumPayloadRatio, 'payload.maximumPayloadRatio'],
    [config.payload.weightPerPayloadRatio, 'payload.weightPerPayloadRatio'],
    [config.payload.maximumFactor, 'payload.maximumFactor'],
    [config.payload.unknownPayloadUpperFactor, 'payload.unknownPayloadUpperFactor'],
    [config.climb.referencePositiveGainMeters, 'climb.referencePositiveGainMeters'],
    [config.climb.weightPerReferenceGain, 'climb.weightPerReferenceGain'],
    [config.climb.climbRateWeightPerMps, 'climb.climbRateWeightPerMps'],
    [config.climb.maximumFactor, 'climb.maximumFactor'],
    [config.confidence.factorCapPenalty, 'confidence.factorCapPenalty'],
    [config.confidence.missingCapacityPenalty, 'confidence.missingCapacityPenalty'],
    [config.confidence.missingWeatherPenalty, 'confidence.missingWeatherPenalty'],
    [config.confidence.partialWeatherPenalty, 'confidence.partialWeatherPenalty'],
    [config.confidence.staleWeatherPenalty, 'confidence.staleWeatherPenalty'],
    [config.confidence.unknownPayloadPenalty, 'confidence.unknownPayloadPenalty'],
    [config.confidence.weatherScorePenaltyRatio, 'confidence.weatherScorePenaltyRatio'],
    [config.reserve.defaultPercent, 'reserve.defaultPercent'],
    [config.reserve.minimumPercent, 'reserve.minimumPercent'],
    [config.reserve.maximumPercent, 'reserve.maximumPercent'],
  ];
  for (const [value, name] of finiteValues) requireNonNegative(value, name);

  if (
    config.wind.neutralThresholdMps > config.wind.moderateThresholdMps ||
    config.wind.moderateThresholdMps > config.wind.strongThresholdMps
  ) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Wind thresholds must be ordered from neutral to strong.',
    );
  }
  if (
    config.reserve.minimumPercent < 20 ||
    config.reserve.maximumPercent > 25 ||
    config.reserve.minimumPercent > config.reserve.maximumPercent ||
    config.reserve.defaultPercent < config.reserve.minimumPercent ||
    config.reserve.defaultPercent > config.reserve.maximumPercent
  ) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Battery reserve policy must stay within the supported 20 to 25 percent range.',
    );
  }
  if (config.temperature.neutralMinimumCelsius > config.temperature.neutralMaximumCelsius) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Temperature neutral range must have a minimum no greater than its maximum.',
    );
  }
  if (
    config.scenarioBands.lowerMultiplier > config.scenarioBands.expectedMultiplier ||
    config.scenarioBands.expectedMultiplier > config.scenarioBands.upperMultiplier
  ) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Scenario bands must be ordered lower, expected, upper.',
    );
  }
  if (config.base.minimumUsableHealthPercent > 100 || config.payload.maximumPayloadRatio > 1) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Configured health and payload ratios must remain within their supported range.',
    );
  }
  if (
    config.wind.maximumFactor < 1 ||
    config.temperature.maximumFactor < 1 ||
    config.payload.maximumFactor < 1 ||
    config.climb.maximumFactor < 1 ||
    config.combinedMaximumFactor < 1
  ) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Maximum factors must be at least the neutral multiplier of 1.',
    );
  }
  if (
    config.base.maximumMissionDurationSeconds <= 0 ||
    config.base.numericalPrecisionDecimalPlaces < 0 ||
    !Number.isInteger(config.base.numericalPrecisionDecimalPlaces) ||
    config.payload.referencePayloadGrams <= 0 ||
    config.climb.referencePositiveGainMeters <= 0
  ) {
    throw new BatteryEstimationError(
      'BATTERY_FORMULA_CONFIG_INVALID',
      'Formula base limits and references must be positive valid values.',
    );
  }

  return config;
}

export const BATTERY_FORMULA_MVP_V1_CONFIG: BatteryFormulaConfig = deepFreeze(
  validateBatteryFormulaConfig({
    base: {
      maximumMissionDurationSeconds: 86_400,
      minimumUsableHealthPercent: 0,
      numericalPrecisionDecimalPlaces: 9,
      nominalConsumptionBasis: 'USABLE_NOMINAL_FLIGHT_TIME',
    },
    climb: {
      climbRateWeightPerMps: 0.02,
      maximumFactor: 1.35,
      referencePositiveGainMeters: 100,
      weightPerReferenceGain: 0.08,
    },
    confidence: {
      factorCapPenalty: 10,
      missingCapacityPenalty: 15,
      missingWeatherPenalty: 25,
      partialWeatherPenalty: 15,
      staleWeatherPenalty: 15,
      unknownPayloadPenalty: 10,
      weatherScorePenaltyRatio: 0.2,
    },
    combinedMaximumFactor: 3,
    factorConfigVersion: BATTERY_FACTOR_CONFIG_VERSION,
    formulaVersion: BATTERY_FORMULA_VERSION,
    payload: {
      maximumFactor: 1.25,
      maximumPayloadRatio: 1,
      referencePayloadGrams: 1_000,
      unknownPayloadUpperFactor: 1.08,
      weightPerPayloadRatio: 0.2,
    },
    reserve: {
      defaultPercent: 20,
      maximumPercent: 25,
      minimumPercent: 20,
      policyVersion: BATTERY_RESERVE_POLICY_VERSION,
    },
    scenarioBands: { expectedMultiplier: 1, lowerMultiplier: 1, upperMultiplier: 1 },
    temperature: {
      coldPenaltyPerDegree: 0.015,
      hotPenaltyPerDegree: 0.01,
      maximumFactor: 1.35,
      missingTemperatureUpperFactor: 1.08,
      neutralMaximumCelsius: 25,
      neutralMinimumCelsius: 15,
    },
    wind: {
      gustWeightPerMps: 0.015,
      maximumFactor: 1.45,
      missingGustUpperPenalty: 0.04,
      missingWeatherUpperFactor: 1.12,
      moderateThresholdMps: 8,
      neutralThresholdMps: 3,
      partialWeatherUpperFactor: 1.06,
      staleWeatherUpperFactor: 1.08,
      strongThresholdMps: 12,
      sustainedWindWeightPerMps: 0.025,
    },
  }),
);

export const BATTERY_FORMULA_MVP_V1_CONFIG_HASH = sha256CanonicalJson(
  BATTERY_FORMULA_MVP_V1_CONFIG,
);
