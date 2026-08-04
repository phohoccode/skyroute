import assert from 'node:assert/strict';

import { BatteryEstimationService } from '../src/modules/battery-estimation/battery-estimation.service';
import type { BatteryEstimationInput } from '../src/modules/battery-estimation/battery-estimation.types';
import { ANALYSIS_RULE_VERSION_UNASSIGNED } from '../src/modules/analyses/analysis-snapshot.contract';
import { ROUTE_CALCULATION_VERSION } from '../src/modules/flight-plans/dto/route-calculation.response';
import { WaypointType } from '../src/modules/flight-plans/entities/flight-plan.enums';

function fixture(
  overrides: {
    healthPercent?: number;
    payload?: BatteryEstimationInput['payload'];
    reservePercent?: number;
    totalMissionSeconds?: number;
    weather?: BatteryEstimationInput['weather'];
  } = {},
): BatteryEstimationInput {
  const healthPercent = overrides.healthPercent ?? 80;
  const travelSeconds = 900;
  const returnSeconds = 300;
  const hoverSeconds = 600;
  return {
    analysisId: 'verify-m9',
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
            nominalMinutes: '30.000',
            source: 'STANDARD_MODEL',
            sourceLabel: 'Verification drone',
            unit: 'minutes',
          },
          formula: 'nominalValue × healthPercent ÷ 100',
          healthPercent: String(healthPercent),
        },
        healthPercent,
        id: 'battery-verify',
        nominalCapacityMilliampHours: 5_000,
      },
      calculation: {
        calculationVersion: ROUTE_CALCULATION_VERSION,
        diagnostics: [],
        kpis: {
          outboundDistanceMeters: 2_000,
          outboundTravelSeconds: travelSeconds,
          returnDistanceMeters: 800,
          returnSpeedMps: 5,
          returnTravelSeconds: returnSeconds,
          reserveTimeSeconds: null,
          segmentCount: 2,
          totalDistanceMeters: 2_800,
          totalHoverSeconds: hoverSeconds,
          totalMissionSeconds:
            overrides.totalMissionSeconds ?? travelSeconds + returnSeconds + hoverSeconds,
          totalTravelSeconds: travelSeconds + returnSeconds,
          waypointCount: 2,
        },
        routeVersion: 1,
        segments: [
          {
            cumulativeDistanceMeters: 2_000,
            cumulativeElapsedSeconds: travelSeconds,
            distanceMeters: 2_000,
            from: {
              altitudeMeters: 30,
              latitude: 16,
              longitude: 108,
              order: 0,
              type: WaypointType.HOME,
            },
            index: 0,
            speedMps: 5,
            speedSource: 'DESTINATION_WAYPOINT',
            to: {
              altitudeMeters: 180,
              latitude: 16.02,
              longitude: 108.02,
              order: 1,
              type: WaypointType.WAYPOINT,
            },
            travelSeconds,
            type: 'OUTBOUND',
          },
          {
            cumulativeDistanceMeters: 2_800,
            cumulativeElapsedSeconds: travelSeconds + returnSeconds,
            distanceMeters: 800,
            from: {
              altitudeMeters: 180,
              latitude: 16.02,
              longitude: 108.02,
              order: 1,
              type: WaypointType.WAYPOINT,
            },
            index: 1,
            speedMps: 5,
            speedSource: 'LAST_WAYPOINT',
            to: {
              altitudeMeters: 30,
              latitude: 16,
              longitude: 108,
              order: 0,
              type: WaypointType.HOME,
            },
            travelSeconds: returnSeconds,
            type: 'RETURN_HOME',
          },
        ],
        timeline: [],
      },
      drone: {
        customSpecs: null,
        displayName: 'Verification drone',
        droneModel: {
          id: 'model-verify',
          manufacturer: 'SkyRoute',
          modelName: 'Verifier',
          version: 1,
        },
        effectiveSpecifications: {
          cruiseSpeedMps: 5,
          maxSpeedMps: 10,
          maxWindSpeedMps: 12,
          nominalFlightMinutes: 30,
          source: 'STANDARD_MODEL',
          weightKg: 1,
        },
        id: 'drone-verify',
        source: 'STANDARD_MODEL',
      },
      route: {
        flightPlanId: 'plan-verify',
        reservePercent: overrides.reservePercent ?? 20,
        routeVersion: 1,
        scheduledAt: '2030-01-01T00:00:00.000Z',
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 16,
            longitude: 108,
            order: 0,
            speedMps: 5,
            type: WaypointType.HOME,
          },
          {
            altitudeMeters: 180,
            hoverSeconds,
            latitude: 16.02,
            longitude: 108.02,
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

function weather(
  samples: NonNullable<BatteryEstimationInput['weather']>['samples'],
  coverageStatus: 'COMPLETE' | 'PARTIAL' = 'COMPLETE',
  freshnessStatus: 'FRESH' | 'STALE' = 'FRESH',
): NonNullable<BatteryEstimationInput['weather']> {
  return { coverageStatus, freshnessStatus, samples, sourceAnalysisId: 'verify-m9' };
}

function assertOrdered(input: BatteryEstimationInput, service: BatteryEstimationService): void {
  const result = service.estimate(input);
  assert.equal(result.status, 'AVAILABLE');
  assert.ok(result.scenarios !== null);
  assert.ok(
    result.scenarios.lower.consumptionFraction <= result.scenarios.expected.consumptionFraction,
  );
  assert.ok(
    result.scenarios.expected.consumptionFraction <= result.scenarios.upper.consumptionFraction,
  );
}

function run(): void {
  const service = new BatteryEstimationService();
  const standard = service.estimate(fixture({ healthPercent: 100 }));
  const lowHealth = service.estimate(fixture({ healthPercent: 50 }));
  const unknownPayload = service.estimate(fixture());
  const knownPayload = service.estimate(
    fixture({ payload: { massGrams: 500, referencePayloadGrams: 1_000 } }),
  );
  const strongWind = service.estimate(
    fixture({
      weather: weather([
        {
          durationSeconds: 1_200,
          gustMetersPerSecond: 20,
          segmentIndex: 0,
          sustainedWindMetersPerSecond: 15,
          temperatureCelsius: 20,
        },
      ]),
    }),
  );
  const gustOnly = service.estimate(
    fixture({
      weather: weather([
        {
          durationSeconds: 1_200,
          gustMetersPerSecond: 18,
          segmentIndex: 0,
          sustainedWindMetersPerSecond: 2,
          temperatureCelsius: 20,
        },
      ]),
    }),
  );
  const temperatureExtremes = service.estimate(
    fixture({
      weather: weather([
        {
          durationSeconds: 600,
          gustMetersPerSecond: 4,
          segmentIndex: 0,
          sustainedWindMetersPerSecond: 4,
          temperatureCelsius: -10,
        },
        {
          durationSeconds: 600,
          gustMetersPerSecond: 4,
          segmentIndex: 1,
          sustainedWindMetersPerSecond: 4,
          temperatureCelsius: 40,
        },
      ]),
    }),
  );
  const stalePartial = service.estimate(
    fixture({
      weather: weather(
        [
          {
            durationSeconds: 1_200,
            gustMetersPerSecond: null,
            segmentIndex: 0,
            sustainedWindMetersPerSecond: 5,
            temperatureCelsius: null,
          },
        ],
        'PARTIAL',
        'STALE',
      ),
    }),
  );
  const overCapacity = service.estimate(fixture({ healthPercent: 50 }));
  const reserveMatrix = [0, 0.2, 1, 10, 19, 20, 21, 30, 50, 80, 99, 100] as const;

  assert.equal(standard.metadata.formulaVersion, 'battery-formula-mvp-v1');
  assert.equal(lowHealth.base.usableFlightTimeSeconds, 900);
  assert.equal(standard.base.returnHomeSeconds, 300);
  assert.equal(unknownPayload.factors.payload.status, 'unavailable');
  assert.ok(knownPayload.factors.payload.expectedMultiplier > 1);
  assert.ok(strongWind.factors.wind.expectedMultiplier > 1);
  assert.ok(gustOnly.factors.wind.upperMultiplier > gustOnly.factors.wind.expectedMultiplier);
  assert.ok(temperatureExtremes.factors.temperature.upperMultiplier > 1);
  assert.equal(stalePartial.factors.wind.status, 'partial');
  assert.ok(
    overCapacity.scenarios !== null && overCapacity.scenarios.upper.consumptionPercent > 100,
  );
  for (const reservePercent of reserveMatrix) {
    const estimate = service.estimate(fixture({ reservePercent }));
    assert.equal(estimate.status, 'AVAILABLE');
    assert.equal(estimate.reserve.thresholdPercent, reservePercent);
    assert.equal(estimate.reserve.thresholdFraction, reservePercent / 100);
    assert.ok(Number.isFinite(estimate.reserve.upperFinalMargin));
  }
  assertOrdered(fixture(), service);
  assertOrdered(
    fixture({
      weather: weather([
        {
          durationSeconds: 1_200,
          gustMetersPerSecond: 16,
          segmentIndex: 0,
          sustainedWindMetersPerSecond: 12,
          temperatureCelsius: 5,
        },
      ]),
    }),
    service,
  );
  assert.deepEqual(service.estimate(fixture()), service.estimate(fixture()));
}

try {
  run();
  process.stdout.write('M9 battery formula verification passed.\n');
} catch (error: unknown) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
