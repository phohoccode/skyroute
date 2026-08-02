import { describe, expect, it } from 'vitest';

import { haversineMeters } from '@api/modules/flight-logs/flight-log-processing.worker';
import { buildPredictionMetricRows } from '@api/modules/flight-logs/flight-log-prediction-metrics';
import {
  PredictionMetricCode,
  PredictionMetricStatus,
} from '@api/modules/flight-logs/entities/flight-log.enums';
import type { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';

describe('Flight Log processing metrics', () => {
  it('calculates geodesic distance without rounding normalized GPS coordinates', () => {
    const distance = haversineMeters(
      { latitude: '10.7769123', longitude: '106.7009123' },
      { latitude: '10.7769124', longitude: '106.7009124' },
    );

    expect(distance).toBeGreaterThan(0);
    expect(distance).toBeLessThan(1);
  });

  it('keeps distance finite when a route crosses the international date line at a high latitude', () => {
    const distance = haversineMeters(
      { latitude: '89.999', longitude: '179.999' },
      { latitude: '89.999', longitude: '-179.999' },
    );

    expect(Number.isFinite(distance)).toBe(true);
    expect(distance).toBeGreaterThan(0);
    expect(distance).toBeLessThan(1);
  });

  it('persists safe calculated, unavailable, and undefined-percentage metric states', () => {
    const log = {
      actualBatteryConsumedPercent: '20',
      actualBatteryEndPercent: '80',
      actualDistanceMeters: '0',
      actualDurationSeconds: '100',
      analysisId: '9',
      id: '4',
      predictionSnapshot: {
        predictedBatteryConsumptionPercent: '25',
        predictedBatteryRemainingPercent: null,
        predictedDistanceMeters: '1',
        predictedDurationSeconds: '120',
      },
    } as FlightLog;

    const metrics = buildPredictionMetricRows(log);

    expect(metrics).toEqual([
      expect.objectContaining({
        absoluteError: '1',
        metricCode: PredictionMetricCode.DISTANCE,
        metricStatus: PredictionMetricStatus.UNDEFINED_PERCENTAGE,
        percentageError: null,
      }),
      expect.objectContaining({
        absoluteError: '20',
        metricCode: PredictionMetricCode.DURATION,
        metricStatus: PredictionMetricStatus.CALCULATED,
        percentageError: '20',
      }),
      expect.objectContaining({
        absoluteError: '5',
        metricCode: PredictionMetricCode.BATTERY_CONSUMPTION,
        metricStatus: PredictionMetricStatus.CALCULATED,
        percentageError: '25',
      }),
      expect.objectContaining({
        metricCode: PredictionMetricCode.BATTERY_REMAINING,
        metricStatus: PredictionMetricStatus.UNAVAILABLE,
        percentageError: null,
        predictedValue: null,
      }),
    ]);
  });
});
