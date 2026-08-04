import { describe, expect, it } from 'vitest';

import {
  BATTERY_FORMULA_MVP_V1_CONFIG,
  BATTERY_FORMULA_VERSION,
  validateBatteryFormulaConfig,
} from '@api/modules/battery-estimation/battery-formula.config';
import { BatteryEstimationError } from '@api/modules/battery-estimation/battery-estimation.errors';
import { BatteryEstimationService } from '@api/modules/battery-estimation/battery-estimation.service';
import type { BatteryEstimationInput } from '@api/modules/battery-estimation/battery-estimation.types';
import { ANALYSIS_RULE_VERSION_UNASSIGNED } from '@api/modules/analyses/analysis-snapshot.contract';
import { ROUTE_CALCULATION_VERSION } from '@api/modules/flight-plans/dto/route-calculation.response';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

function input(
  overrides: {
    healthPercent?: number;
    hoverSeconds?: number;
    nominalCapacityMilliampHours?: number | null;
    nominalFlightMinutes?: number;
    payload?: BatteryEstimationInput['payload'];
    segments?: BatteryEstimationInput['inputSnapshot']['calculation']['segments'];
    totalMissionSeconds?: number;
    travelSeconds?: number;
    weather?: BatteryEstimationInput['weather'];
  } = {},
): BatteryEstimationInput {
  const travelSeconds = overrides.travelSeconds ?? 600;
  const hoverSeconds = overrides.hoverSeconds ?? 120;
  const returnSeconds = 300;
  const segments = overrides.segments ?? [
    {
      cumulativeDistanceMeters: 1_000,
      cumulativeElapsedSeconds: travelSeconds,
      distanceMeters: 1_000,
      from: { altitudeMeters: 50, latitude: 16, longitude: 108, order: 0, type: WaypointType.HOME },
      index: 0,
      speedMps: 5,
      speedSource: 'DESTINATION_WAYPOINT' as const,
      to: {
        altitudeMeters: 80,
        latitude: 16.001,
        longitude: 108.001,
        order: 1,
        type: WaypointType.WAYPOINT,
      },
      travelSeconds,
      type: 'OUTBOUND' as const,
    },
    {
      cumulativeDistanceMeters: 2_000,
      cumulativeElapsedSeconds: travelSeconds + returnSeconds,
      distanceMeters: 1_000,
      from: {
        altitudeMeters: 80,
        latitude: 16.001,
        longitude: 108.001,
        order: 1,
        type: WaypointType.WAYPOINT,
      },
      index: 1,
      speedMps: 5,
      speedSource: 'LAST_WAYPOINT' as const,
      to: { altitudeMeters: 50, latitude: 16, longitude: 108, order: 0, type: WaypointType.HOME },
      travelSeconds: returnSeconds,
      type: 'RETURN_HOME' as const,
    },
  ];
  const totalMissionSeconds =
    overrides.totalMissionSeconds ?? travelSeconds + hoverSeconds + returnSeconds;
  return {
    analysisId: 'analysis-1',
    inputSnapshot: {
      analysisConfig: { ruleVersion: ANALYSIS_RULE_VERSION_UNASSIGNED, version: 'mvp-v1' },
      battery: {
        effectiveSpecifications: {
          capacity: {
            effectiveMilliampHours: '4000.000',
            nominalMilliampHours: '5000.000',
            unit: 'mAh',
          },
          flightTimeBasis: {
            effectiveMinutes: '24.000',
            nominalMinutes: String(overrides.nominalFlightMinutes ?? 30),
            source: 'STANDARD_MODEL',
            sourceLabel: 'Fixture drone',
            unit: 'minutes',
          },
          formula: 'nominalValue × healthPercent ÷ 100',
          healthPercent: String(overrides.healthPercent ?? 80),
        },
        healthPercent: overrides.healthPercent ?? 80,
        id: 'battery-1',
        nominalCapacityMilliampHours:
          overrides.nominalCapacityMilliampHours === undefined
            ? 5_000
            : overrides.nominalCapacityMilliampHours,
      },
      calculation: {
        calculationVersion: ROUTE_CALCULATION_VERSION,
        diagnostics: [],
        kpis: {
          outboundDistanceMeters: 1_000,
          outboundTravelSeconds: travelSeconds,
          returnDistanceMeters: 1_000,
          returnSpeedMps: 5,
          returnTravelSeconds: returnSeconds,
          reserveTimeSeconds: null,
          segmentCount: segments.length,
          totalDistanceMeters: 2_000,
          totalHoverSeconds: hoverSeconds,
          totalMissionSeconds,
          totalTravelSeconds: travelSeconds + returnSeconds,
          waypointCount: 2,
        },
        routeVersion: 1,
        segments,
        timeline: [],
      },
      drone: {
        customSpecs: null,
        displayName: 'Fixture drone',
        droneModel: { id: 'model-1', manufacturer: 'SkyRoute', modelName: 'Fixture', version: 1 },
        effectiveSpecifications: {
          cruiseSpeedMps: 5,
          maxSpeedMps: 10,
          maxWindSpeedMps: 12,
          nominalFlightMinutes: overrides.nominalFlightMinutes ?? 30,
          source: 'STANDARD_MODEL',
          weightKg: 1,
        },
        id: 'drone-1',
        source: 'STANDARD_MODEL',
      },
      route: {
        flightPlanId: 'plan-1',
        reservePercent: 20,
        routeVersion: 1,
        scheduledAt: '2030-01-01T00:00:00.000Z',
        waypoints: [
          {
            altitudeMeters: 50,
            hoverSeconds: 0,
            latitude: 16,
            longitude: 108,
            order: 0,
            speedMps: 5,
            type: WaypointType.HOME,
          },
          {
            altitudeMeters: 80,
            hoverSeconds,
            latitude: 16.001,
            longitude: 108.001,
            order: 1,
            speedMps: 5,
            type: WaypointType.WAYPOINT,
          },
        ],
      },
      snapshotVersion: 'mvp-v1',
    },
    payload: overrides.payload ?? null,
    weather: overrides.weather ?? null,
  };
}

const service = new BatteryEstimationService();

describe('BatteryEstimationService', () => {
  it('uses an immutable, validated formula configuration', () => {
    expect(BATTERY_FORMULA_MVP_V1_CONFIG.formulaVersion).toBe(BATTERY_FORMULA_VERSION);
    expect(Object.isFrozen(BATTERY_FORMULA_MVP_V1_CONFIG)).toBe(true);
    expect(() =>
      validateBatteryFormulaConfig({
        ...BATTERY_FORMULA_MVP_V1_CONFIG,
        scenarioBands: { expectedMultiplier: 1, lowerMultiplier: 1.1, upperMultiplier: 1.2 },
      }),
    ).toThrow(BatteryEstimationError);
  });

  it('derives usable capacity and flight-time basis without a falsy health fallback or early rounding', () => {
    const healthy = service.estimate(input({ healthPercent: 100 }));
    const degraded = service.estimate(input({ healthPercent: 80.25 }));
    const empty = service.estimate(input({ healthPercent: 0 }));

    expect(healthy.base.usableCapacityMilliampHours).toBe(5_000);
    expect(healthy.base.usableFlightTimeSeconds).toBe(1_800);
    expect(degraded.base.usableCapacityMilliampHours).toBe(4_012.5);
    expect(degraded.base.usableFlightTimeSeconds).toBe(1_444.5);
    expect(empty.status).toBe('UNAVAILABLE');
    expect(empty.base.usableCapacityMilliampHours).toBe(0);
    expect(empty.base.usableFlightTimeSeconds).toBe(0);
  });

  it('includes travel, hover, and return-home time in normalized base consumption without reserve', () => {
    const estimate = service.estimate(input({ healthPercent: 100 }));

    expect(estimate.base.baseConsumptionFraction).toBe(0.5666666666666667);
    expect(estimate.base.returnHomeSeconds).toBe(300);
    expect(estimate.base.hoverSeconds).toBe(120);
    expect(estimate.scenarios?.expected.consumptionPercent).toBeGreaterThan(56);
  });

  it('returns an unavailable state when the nominal flight-time basis is absent', () => {
    const estimate = service.estimate(input({ nominalFlightMinutes: 0 }));

    expect(estimate.status).toBe('UNAVAILABLE');
    expect(estimate.reasonCodes).toContain('BATTERY_NOMINAL_FLIGHT_TIME_UNAVAILABLE');
    expect(estimate.scenarios).toBeNull();
  });

  it('retains normalized consumption when capacity is unavailable and omits only mAh output', () => {
    const estimate = service.estimate(input({ nominalCapacityMilliampHours: null }));

    expect(estimate.status).toBe('AVAILABLE');
    expect(estimate.base.basisType).toBe('NOMINAL_FLIGHT_TIME');
    expect(estimate.base.usableCapacityMilliampHours).toBeNull();
    expect(estimate.scenarios?.expected.consumedMilliampHours).toBeNull();
  });

  it('uses duration-weighted wind and temperature samples while retaining gust uncertainty in upper consumption', () => {
    const estimate = service.estimate(
      input({
        weather: {
          coverageStatus: 'COMPLETE',
          freshnessStatus: 'FRESH',
          sourceAnalysisId: 'analysis-1',
          samples: [
            {
              durationSeconds: 900,
              gustMetersPerSecond: 4,
              segmentIndex: 0,
              sustainedWindMetersPerSecond: 4,
              temperatureCelsius: 20,
            },
            {
              durationSeconds: 60,
              gustMetersPerSecond: 18,
              segmentIndex: 1,
              sustainedWindMetersPerSecond: 14,
              temperatureCelsius: -5,
            },
          ],
        },
      }),
    );

    expect(estimate.factors.wind.sourceInputs.weightedSustainedWindMps).toBeCloseTo(4.625);
    expect(estimate.factors.wind.upperMultiplier).toBeGreaterThan(
      estimate.factors.wind.expectedMultiplier,
    );
    expect(estimate.factors.temperature.upperMultiplier).toBeGreaterThan(
      estimate.factors.temperature.expectedMultiplier,
    );
  });

  it('widens the upper band for unavailable or stale partial weather instead of inventing calm conditions', () => {
    const unavailable = service.estimate(input());
    const stalePartial = service.estimate(
      input({
        weather: {
          coverageStatus: 'PARTIAL',
          freshnessStatus: 'STALE',
          sourceAnalysisId: 'analysis-1',
          samples: [
            {
              durationSeconds: 900,
              gustMetersPerSecond: null,
              segmentIndex: 0,
              sustainedWindMetersPerSecond: 5,
              temperatureCelsius: null,
            },
          ],
        },
      }),
    );

    expect(unavailable.factors.wind.status).toBe('unavailable');
    expect(unavailable.factors.wind.expectedMultiplier).toBe(1);
    expect(unavailable.factors.wind.upperMultiplier).toBeGreaterThan(1);
    expect(stalePartial.factors.wind.reasonCodes).toEqual(
      expect.arrayContaining(['WEATHER_PARTIAL', 'WEATHER_STALE', 'WIND_GUST_UNAVAILABLE']),
    );
  });

  it('does not invent payload input and computes climb only from positive planned altitude gain', () => {
    const unknownPayload = service.estimate(input());
    const knownPayload = service.estimate(
      input({ payload: { massGrams: 500, referencePayloadGrams: 1_000 } }),
    );

    expect(unknownPayload.factors.payload.status).toBe('unavailable');
    expect(unknownPayload.factors.payload.upperMultiplier).toBeGreaterThan(1);
    expect(knownPayload.factors.payload.expectedMultiplier).toBe(1.1);
    expect(knownPayload.factors.climb.sourceInputs.totalPositiveGainMeters).toBe(30);
    expect(knownPayload.factors.climb.expectedMultiplier).toBeGreaterThan(1);
  });

  it('keeps lower, expected, and upper ordering and permits consumption above 100 percent', () => {
    const estimate = service.estimate(
      input({ healthPercent: 50, totalMissionSeconds: 5_000, travelSeconds: 4_580 }),
    );
    const scenarios = estimate.scenarios;

    expect(scenarios).not.toBeNull();
    expect(scenarios?.lower.consumptionFraction).toBeLessThanOrEqual(
      scenarios?.expected.consumptionFraction ?? Number.POSITIVE_INFINITY,
    );
    expect(scenarios?.expected.consumptionFraction).toBeLessThanOrEqual(
      scenarios?.upper.consumptionFraction ?? Number.NEGATIVE_INFINITY,
    );
    expect(scenarios?.upper.consumptionPercent).toBeGreaterThan(100);
  });

  it('rejects invalid health and weather from another immutable analysis attempt', () => {
    expect(() => service.estimate(input({ healthPercent: 100.01 }))).toThrow(
      BatteryEstimationError,
    );
    expect(() =>
      service.estimate(
        input({
          weather: {
            coverageStatus: 'COMPLETE',
            freshnessStatus: 'FRESH',
            sourceAnalysisId: 'another-analysis',
            samples: [],
          },
        }),
      ),
    ).toThrow(BatteryEstimationError);
  });

  it('distributes consumption across waypoint, hover, and Return Home events', () => {
    const estimate = service.estimate(input());
    const events = estimate.timeline.map((point) => point.eventType);
    const final = estimate.timeline.at(-1);

    expect(events).toEqual([
      'MISSION_START',
      'WAYPOINT_ARRIVAL',
      'WAYPOINT_HOVER_COMPLETE',
      'RETURN_HOME_START',
      'RETURN_HOME_COMPLETE',
      'MISSION_COMPLETE',
    ]);
    expect(estimate.timeline[0]?.expectedRemainingFraction).toBe(1);
    expect(final?.expectedCumulativeConsumptionFraction).toBeCloseTo(
      estimate.scenarios?.expected.consumptionFraction ?? 0,
      6,
    );
    expect(final?.expectedRemainingFraction).toBeCloseTo(
      estimate.scenarios?.expected.remainingFraction ?? 0,
      6,
    );
    expect(final?.expectedRemainingFraction).toBeLessThan(
      estimate.timeline[1]?.expectedRemainingFraction ?? 1,
    );
    expect(final?.segmentType).toBe('RETURN_HOME');
    const arrivalConsumption = estimate.timeline[1]?.expectedCumulativeConsumptionFraction ?? 0;
    const hoverConsumption =
      (estimate.timeline[2]?.expectedCumulativeConsumptionFraction ?? 0) - arrivalConsumption;
    expect(arrivalConsumption / hoverConsumption).toBeCloseTo(5, 6);
  });

  it('keeps timeline ordering invariants and nullable mAh without inventing capacity', () => {
    const estimate = service.estimate(
      input({ hoverSeconds: 0, nominalCapacityMilliampHours: null }),
    );

    for (const [index, point] of estimate.timeline.entries()) {
      expect(point.expectedRemainingMilliampHours).toBeNull();
      expect(point.lowerRemainingFraction).toBeGreaterThanOrEqual(point.expectedRemainingFraction);
      expect(point.expectedRemainingFraction).toBeGreaterThanOrEqual(point.upperRemainingFraction);
      if (index === 0) continue;
      const previous = estimate.timeline[index - 1];
      expect(previous).toBeDefined();
      expect(point.cumulativeElapsedSeconds).toBeGreaterThanOrEqual(
        previous?.cumulativeElapsedSeconds ?? 0,
      );
      expect(point.cumulativeDistanceMeters).toBeGreaterThanOrEqual(
        previous?.cumulativeDistanceMeters ?? 0,
      );
      expect(point.expectedCumulativeConsumptionFraction).toBeGreaterThanOrEqual(
        previous?.expectedCumulativeConsumptionFraction ?? 0,
      );
      expect(point.expectedRemainingFraction).toBeLessThanOrEqual(
        previous?.expectedRemainingFraction ?? 1,
      );
    }
    expect(estimate.timeline[1]?.expectedCumulativeConsumptionFraction).toBe(
      estimate.timeline[2]?.expectedCumulativeConsumptionFraction,
    );
  });

  it('returns separate deterministic capacity and reserve blockers without clamping deficit', () => {
    const estimate = service.estimate(
      input({ healthPercent: 50, totalMissionSeconds: 5_000, travelSeconds: 4_580 }),
    );

    expect(estimate.blockers.map((blocker) => blocker.code)).toEqual([
      'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY',
      'BATTERY_RETURN_RESERVE_NOT_MET',
    ]);
    expect(estimate.reserve.upperPasses).toBe(false);
    expect(estimate.timeline.at(-1)?.upperRemainingFraction).toBeLessThan(0);
    expect(estimate.timeline.at(-1)?.upperRemainingMilliampHours).toBeLessThan(0);
  });

  it('keeps exact reserve boundary valid and exposes confidence inputs', () => {
    const source = input({ travelSeconds: 430 });
    const baseline = service.estimate(source);
    const finalUpper = baseline.timeline.at(-1)?.upperRemainingFraction ?? 0;
    const boundary = service.estimate({
      ...source,
      inputSnapshot: {
        ...source.inputSnapshot,
        route: {
          ...source.inputSnapshot.route,
          reservePercent: finalUpper * 100,
        },
      },
    });

    expect(boundary.reserve.upperPasses).toBe(true);
    expect(boundary.confidence.version).toBe('battery-confidence-mvp-v1');
    expect(boundary.confidence.score).not.toBeNull();
    expect(boundary.metadata.distributionStrategyVersion).toBe(
      'duration-weighted-route-factor-mvp-v1',
    );
  });

  it('uses the saved plan reserve across the full percentage range', () => {
    const withReserve = (
      reservePercent: number,
      source: BatteryEstimationInput = input(),
    ): BatteryEstimationInput => {
      return {
        ...source,
        inputSnapshot: {
          ...source.inputSnapshot,
          route: { ...source.inputSnapshot.route, reservePercent },
        },
      };
    };

    for (const reservePercent of [0, 1, 10, 19, 20, 21, 25, 30, 50, 80, 99, 100]) {
      const estimate = service.estimate(withReserve(reservePercent));
      expect(estimate.reserve.thresholdPercent).toBe(reservePercent);
      expect(estimate.reserve.thresholdFraction).toBe(reservePercent / 100);
    }

    const highReserve = service.estimate(withReserve(99));
    expect(highReserve.status).toBe('AVAILABLE');
    expect(highReserve.reserve.upperPasses).toBe(false);
    expect(highReserve.blockers).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'BATTERY_RETURN_RESERVE_NOT_MET' })]),
    );

    const shortRoute = input({
      healthPercent: 100,
      hoverSeconds: 0,
      nominalFlightMinutes: 60,
      travelSeconds: 60,
    });
    for (const reservePercent of [10, 20, 21, 30, 50]) {
      expect(service.estimate(withReserve(reservePercent, shortRoute)).reserve.upperPasses).toBe(
        true,
      );
    }

    const longRoute = input({ healthPercent: 100, nominalFlightMinutes: 45 });
    expect(service.estimate(withReserve(20, longRoute)).reserve.upperPasses).toBe(true);
    for (const reservePercent of [50, 80, 99]) {
      const estimate = service.estimate(withReserve(reservePercent, longRoute));
      expect(estimate.reserve.upperPasses).toBe(false);
      expect(estimate.blockers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'BATTERY_RETURN_RESERVE_NOT_MET' }),
        ]),
      );
    }

    for (const invalid of [-0.01, 100.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => service.estimate(withReserve(invalid))).toThrowError(
        expect.objectContaining({ code: 'BATTERY_RESERVE_CONFIG_INVALID' }),
      );
    }
    expect(() =>
      validateBatteryFormulaConfig({
        ...BATTERY_FORMULA_MVP_V1_CONFIG,
        reserve: { ...BATTERY_FORMULA_MVP_V1_CONFIG.reserve, defaultPercent: 26 },
      }),
    ).toThrow(BatteryEstimationError);
  });

  it('uses strict greater-than semantics for the capacity blocker at exactly 100 percent', () => {
    const baselineInput = input({ healthPercent: 100, hoverSeconds: 0 });
    const baseline = service.estimate(baselineInput);
    const upperMultiplier = baseline.scenarios?.upper.combinedMultiplier ?? 1;
    const exactInput = input({
      healthPercent: 100,
      hoverSeconds: 0,
      nominalFlightMinutes: (900 * upperMultiplier) / 60,
    });
    const exact = service.estimate(exactInput);
    const below = service.estimate(
      input({
        healthPercent: 100,
        hoverSeconds: 0,
        nominalFlightMinutes: (900 * upperMultiplier * 1.01) / 60,
      }),
    );

    expect(exact.scenarios?.upper.consumptionFraction).toBeCloseTo(1, 10);
    expect(exact.blockers.map((blocker) => blocker.code)).not.toContain(
      'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY',
    );
    expect(exact.blockers.map((blocker) => blocker.code)).toContain(
      'BATTERY_RETURN_RESERVE_NOT_MET',
    );
    expect(below.scenarios?.upper.consumptionFraction).toBeLessThan(1);
    expect(below.blockers.map((blocker) => blocker.code)).not.toContain(
      'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY',
    );
  });

  it('produces deterministic confidence reasons for missing and stale data', () => {
    const missing = service.estimate(input());
    const stale = service.estimate(
      input({
        weather: {
          confidenceScore: 50,
          coverageStatus: 'PARTIAL',
          freshnessStatus: 'STALE',
          sourceAnalysisId: 'analysis-1',
          samples: [
            {
              durationSeconds: 900,
              gustMetersPerSecond: null,
              segmentIndex: 0,
              sustainedWindMetersPerSecond: 5,
              temperatureCelsius: null,
            },
          ],
        },
      }),
    );
    const repeated = service.estimate(input());

    expect(missing.confidence.reasons).toContain('WEATHER_UNAVAILABLE');
    expect(stale.confidence.reasons).toEqual(
      expect.arrayContaining(['WEATHER_PARTIAL', 'WEATHER_STALE', 'WEATHER_CONFIDENCE_REDUCED']),
    );
    expect(stale.confidence.score).toBeLessThan(missing.confidence.score ?? 101);
    expect(repeated.confidence).toEqual(missing.confidence);
    expect(repeated.timeline.map((point) => point.timelineKey)).toEqual(
      missing.timeline.map((point) => point.timelineKey),
    );
  });

  it('keeps confidence independent from blocker severity and reports factor caps', () => {
    const completeWeather: BatteryEstimationInput['weather'] = {
      confidenceScore: 100,
      coverageStatus: 'COMPLETE',
      freshnessStatus: 'FRESH',
      sourceAnalysisId: 'analysis-1',
      samples: [
        {
          durationSeconds: 1_020,
          gustMetersPerSecond: 2,
          segmentIndex: 0,
          sustainedWindMetersPerSecond: 2,
          temperatureCelsius: 20,
        },
      ],
    };
    const dangerous = service.estimate(
      input({
        healthPercent: 20,
        payload: { massGrams: 0, referencePayloadGrams: 1_000 },
        weather: completeWeather,
      }),
    );
    const source = input({ weather: completeWeather });
    const steepSegments = source.inputSnapshot.calculation.segments.map((segment, index) =>
      index === 0
        ? {
            ...segment,
            to: { ...segment.to, altitudeMeters: 10_000 },
          }
        : segment,
    );
    const capped = service.estimate(input({ segments: steepSegments, weather: completeWeather }));

    expect(dangerous.blockers.length).toBeGreaterThan(0);
    expect(dangerous.confidence.level).toBe('HIGH');
    expect(capped.reasonCodes).toContain('FACTOR_CAP_APPLIED');
    expect(capped.confidence.reasons).toContain('FACTOR_CAP_APPLIED');
  });
});
