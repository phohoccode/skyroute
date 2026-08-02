import { FLIGHT_LOG_PROCESSING_VERSION } from '@api/config/flight-log-processing.config';

import { PredictionMetricCode, PredictionMetricStatus } from './entities/flight-log.enums';
import type { FlightLog } from './entities/flight-log.entity';

export function buildPredictionMetricRows(log: FlightLog) {
  const predicted = log.predictionSnapshot;
  const definitions: readonly Readonly<{
    actualValue: string | null;
    code: PredictionMetricCode;
    predictedValue: string | null | undefined;
    unit: string;
  }>[] = [
    {
      actualValue: log.actualDistanceMeters,
      code: PredictionMetricCode.DISTANCE,
      predictedValue: predicted?.predictedDistanceMeters,
      unit: 'meters',
    },
    {
      actualValue: log.actualDurationSeconds,
      code: PredictionMetricCode.DURATION,
      predictedValue: predicted?.predictedDurationSeconds,
      unit: 'seconds',
    },
    {
      actualValue: log.actualBatteryConsumedPercent,
      code: PredictionMetricCode.BATTERY_CONSUMPTION,
      predictedValue: predicted?.predictedBatteryConsumptionPercent,
      unit: 'percentage_points',
    },
    {
      actualValue: log.actualBatteryEndPercent,
      code: PredictionMetricCode.BATTERY_REMAINING,
      predictedValue: predicted?.predictedBatteryRemainingPercent,
      unit: 'percentage_points',
    },
  ];

  return definitions.map((definition) => {
    const predictedValue = numericOrNull(definition.predictedValue);
    const actualValue = numericOrNull(definition.actualValue);
    const available = predictedValue !== null && actualValue !== null;
    const percentage =
      available && actualValue !== 0
        ? (Math.abs(predictedValue - actualValue) / Math.abs(actualValue)) * 100
        : null;
    return {
      absoluteError: available ? String(Math.abs(predictedValue - actualValue)) : null,
      actualValue: actualValue === null ? null : String(actualValue),
      analysisId: log.analysisId,
      calculationVersion: FLIGHT_LOG_PROCESSING_VERSION,
      flightLogId: log.id,
      metricCode: definition.code,
      metricStatus: !available
        ? PredictionMetricStatus.UNAVAILABLE
        : percentage === null
          ? PredictionMetricStatus.UNDEFINED_PERCENTAGE
          : PredictionMetricStatus.CALCULATED,
      percentageError: percentage === null ? null : String(percentage),
      predictedValue: predictedValue === null ? null : String(predictedValue),
      qualityEligible: false,
      unit: definition.unit,
    };
  });
}

function numericOrNull(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}
