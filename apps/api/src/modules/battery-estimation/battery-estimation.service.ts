import { Injectable } from '@nestjs/common';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { SAFETY_FINDING_CODES } from '@api/modules/analyses/finding-code.catalog';
import { FLIGHT_PLAN_RESERVE_PERCENT } from '@api/modules/flight-plans/flight-plan-reserve.constants';

import {
  BATTERY_CONFIDENCE_VERSION,
  BATTERY_DISTRIBUTION_STRATEGY_VERSION,
  BATTERY_FORMULA_MVP_V1_CONFIG,
} from './battery-formula.config';
import { BatteryEstimationError } from './battery-estimation.errors';
import type {
  BatteryConsumptionEstimate,
  BatteryEstimationBasisType,
  BatteryEstimationInput,
  BatteryPayloadInput,
  BatteryWeatherInput,
  BatteryWeatherSample,
  BatteryTimelinePoint,
} from './battery-estimation.types';

type BatteryBasis = Readonly<{
  baseConsumptionFraction: number | null;
  basisType: BatteryEstimationBasisType;
  healthPercent: number;
  nominalCapacityMilliampHours: number | null;
  nominalFlightTimeSeconds: number | null;
  usableCapacityMilliampHours: number | null;
  usableFlightTimeSeconds: number | null;
}>;

type Multiplier = Readonly<{ expected: number; lower: number; upper: number }>;

function isFiniteNumber(value: number): boolean {
  return Number.isFinite(value);
}

function assertFinite(
  value: number,
  name: string,
  code: BatteryEstimationError['code'] = 'BATTERY_ESTIMATION_INPUT_INVALID',
): void {
  if (!isFiniteNumber(value)) {
    throw new BatteryEstimationError(code, `${name} must be finite.`);
  }
}

function capped(value: number, maximum: number): Readonly<{ applied: boolean; value: number }> {
  assertFinite(value, 'factor value', 'BATTERY_ESTIMATION_NUMERIC_INVALID');
  if (value < 0) {
    throw new BatteryEstimationError(
      'BATTERY_ESTIMATION_NUMERIC_INVALID',
      'Battery factor values cannot be negative.',
    );
  }

  return { applied: value > maximum, value: Math.min(value, maximum) };
}

function weightedAverage(
  samples: readonly BatteryWeatherSample[],
  valueOf: (sample: BatteryWeatherSample) => number | null,
): number | null {
  let weightedValue = 0;
  let totalDuration = 0;
  for (const sample of samples) {
    assertFinite(sample.durationSeconds, 'weather sample durationSeconds');
    if (sample.durationSeconds < 0) {
      throw new BatteryEstimationError(
        'BATTERY_FACTOR_INPUT_INVALID',
        'Weather sample duration cannot be negative.',
      );
    }
    const value = valueOf(sample);
    if (value === null) continue;
    assertFinite(value, 'weather sample value', 'BATTERY_FACTOR_INPUT_INVALID');
    weightedValue += value * sample.durationSeconds;
    totalDuration += sample.durationSeconds;
  }

  return totalDuration === 0 ? null : weightedValue / totalDuration;
}

function maximum(
  samples: readonly BatteryWeatherSample[],
  valueOf: (sample: BatteryWeatherSample) => number | null,
): number | null {
  const values = samples
    .map(valueOf)
    .filter((value): value is number => value !== null)
    .map((value) => {
      assertFinite(value, 'weather sample value', 'BATTERY_FACTOR_INPUT_INVALID');
      return value;
    });

  return values.length === 0 ? null : Math.max(...values);
}

function countAvailable(
  samples: readonly BatteryWeatherSample[],
  valueOf: (sample: BatteryWeatherSample) => number | null,
): number {
  return samples.filter((sample) => valueOf(sample) !== null).length;
}

function uniqueCodes(codes: readonly string[]): readonly string[] {
  return [...new Set(codes)];
}

@Injectable()
export class BatteryEstimationService {
  private readonly config = BATTERY_FORMULA_MVP_V1_CONFIG;
  private readonly configHash = sha256CanonicalJson(this.config);

  public estimate(input: BatteryEstimationInput): BatteryConsumptionEstimate {
    const mission = input.inputSnapshot.calculation.kpis;
    this.assertInput(input);
    const basis = this.basis(input);
    const base = {
      ...basis,
      hoverSeconds: mission.totalHoverSeconds,
      returnHomeSeconds: mission.returnTravelSeconds,
      totalMissionSeconds: mission.totalMissionSeconds,
      travelSeconds: mission.totalTravelSeconds,
    };

    const weather = input.weather;
    const wind = this.windFactor(weather);
    const temperature = this.temperatureFactor(weather);
    const payload = this.payloadFactor(input.payload);
    const climb = this.climbFactor(input);
    const factors = { climb, payload, temperature, wind };
    const metadata = {
      factorConfigHash: this.configHash,
      factorConfigVersion: this.config.factorConfigVersion,
      formulaVersion: this.config.formulaVersion,
      inputSnapshotVersion: input.inputSnapshot.snapshotVersion,
      missingInputPolicies: [
        'MISSING_WEATHER_USES_NEUTRAL_EXPECTED_WITH_CONSERVATIVE_UPPER',
        'MISSING_TEMPERATURE_USES_NEUTRAL_EXPECTED_WITH_CONSERVATIVE_UPPER',
        'UNKNOWN_PAYLOAD_IS_NOT_ASSUMED_TO_BE_KNOWN',
        'MISSING_NOMINAL_FLIGHT_TIME_RETURNS_UNAVAILABLE',
      ],
      units: {
        altitudeGain: 'meters' as const,
        capacity: 'mAh' as const,
        consumption: 'fraction' as const,
        payload: 'grams' as const,
        temperature: 'celsius' as const,
        time: 'seconds' as const,
        wind: 'm/s' as const,
      },
    };
    const confidenceInputs = {
      climbDataAvailable: climb.status !== 'unavailable',
      factorCapApplied: false,
      payloadKnown: payload.status !== 'unavailable',
      temperatureCoverage: weather?.coverageStatus ?? 'UNAVAILABLE',
      weatherCoverage: weather?.coverageStatus ?? 'UNAVAILABLE',
      weatherFreshness: weather?.freshnessStatus ?? 'UNAVAILABLE',
      weatherConfidenceScore: weather?.confidenceScore ?? null,
      routeTimelineComplete: true,
    };

    if (basis.baseConsumptionFraction === null) {
      return {
        assumptions: ['The battery estimate needs a positive nominal flight-time basis.'],
        base,
        confidenceInputs,
        factors,
        metadata: {
          ...metadata,
          distributionStrategyVersion: BATTERY_DISTRIBUTION_STRATEGY_VERSION,
        },
        blockers: [],
        confidence: {
          components: { basis: null },
          level: 'UNAVAILABLE',
          reasons: ['BATTERY_BASIS_UNAVAILABLE'],
          score: null,
          version: BATTERY_CONFIDENCE_VERSION,
        },
        reasonCodes: ['BATTERY_NOMINAL_FLIGHT_TIME_UNAVAILABLE'],
        reserve: this.reserveResult(input, null),
        scenarios: null,
        status: 'UNAVAILABLE',
        timeline: [],
      };
    }

    const baseConsumptionFraction = basis.baseConsumptionFraction;
    const combined = this.combine(factors);
    const scenario = (multiplier: number) => {
      const fraction = baseConsumptionFraction * multiplier;
      assertFinite(fraction, 'consumption fraction', 'BATTERY_ESTIMATION_NUMERIC_INVALID');
      if (fraction < 0) {
        throw new BatteryEstimationError(
          'BATTERY_FORMULA_INVARIANT_FAILED',
          'Consumption fraction cannot be negative.',
        );
      }
      return {
        combinedMultiplier: multiplier,
        consumedMilliampHours:
          basis.usableCapacityMilliampHours === null
            ? null
            : fraction * basis.usableCapacityMilliampHours,
        consumptionFraction: fraction,
        consumptionPercent: fraction * 100,
        remainingFraction: 1 - fraction,
        remainingMilliampHours:
          basis.usableCapacityMilliampHours === null
            ? null
            : basis.usableCapacityMilliampHours * (1 - fraction),
        remainingPercent: (1 - fraction) * 100,
      };
    };
    const scenarios = {
      expected: scenario(combined.expected),
      lower: scenario(combined.lower),
      upper: scenario(combined.upper),
    };
    if (
      scenarios.lower.consumptionFraction > scenarios.expected.consumptionFraction ||
      scenarios.expected.consumptionFraction > scenarios.upper.consumptionFraction
    ) {
      throw new BatteryEstimationError(
        'BATTERY_FORMULA_INVARIANT_FAILED',
        'Battery consumption scenarios must be ordered lower, expected, upper.',
      );
    }

    const timeline = this.createTimeline(input, baseConsumptionFraction, combined);
    const reserve = this.reserveResult(input, timeline);
    const blockers = this.blockers(scenarios, timeline, reserve);
    const factorCapApplied =
      combined.capApplied ||
      Object.values(factors).some((factor) => factor.reasonCodes.includes('FACTOR_CAP_APPLIED'));
    const resolvedConfidenceInputs = { ...confidenceInputs, factorCapApplied };
    const confidence = this.confidence(input, resolvedConfidenceInputs, factors, timeline);

    return {
      assumptions: [
        'This MVP model estimates consumption from nominal flight time, not an electrochemical model.',
        'Temperature is a versioned battery-efficiency heuristic and not a manufacturer operating-range assessment.',
        'Upper consumption is conservative but is not a guaranteed worst case.',
      ],
      base,
      confidenceInputs: resolvedConfidenceInputs,
      factors,
      metadata: {
        ...metadata,
        distributionStrategyVersion: BATTERY_DISTRIBUTION_STRATEGY_VERSION,
      },
      blockers,
      confidence,
      reasonCodes: factorCapApplied ? ['FACTOR_CAP_APPLIED'] : [],
      reserve,
      scenarios,
      status: 'AVAILABLE',
      timeline,
    };
  }

  private resolveReservePercent(input: BatteryEstimationInput): number {
    const reservePercent = input.inputSnapshot.route.reservePercent;
    if (
      !Number.isFinite(reservePercent) ||
      reservePercent < FLIGHT_PLAN_RESERVE_PERCENT.minimum ||
      reservePercent > FLIGHT_PLAN_RESERVE_PERCENT.maximum
    ) {
      throw new BatteryEstimationError(
        'BATTERY_RESERVE_CONFIG_INVALID',
        'Battery reserve must be between 0 and 100 percent.',
      );
    }
    return reservePercent;
  }

  private reserveResult(
    input: BatteryEstimationInput,
    timeline: readonly BatteryTimelinePoint[] | null,
  ): BatteryConsumptionEstimate['reserve'] {
    const reservePercent = this.resolveReservePercent(input);
    const thresholdFraction = reservePercent / 100;
    const finalPoint = timeline?.at(-1);
    const firstBreach =
      timeline?.find((point) => point.upperRemainingFraction < thresholdFraction) ?? null;
    const capacityBreach = timeline?.find((point) => point.upperRemainingFraction <= 0) ?? null;
    const expectedFinalMargin =
      finalPoint === undefined ? null : finalPoint.expectedRemainingFraction - thresholdFraction;
    const upperFinalMargin =
      finalPoint === undefined ? null : finalPoint.upperRemainingFraction - thresholdFraction;

    return {
      defaultPercent: this.config.reserve.defaultPercent,
      capacityBreachTimelineKey: capacityBreach?.timelineKey ?? null,
      expectedFinalMargin,
      expectedPasses:
        finalPoint === undefined ? null : finalPoint.expectedRemainingFraction >= thresholdFraction,
      firstBreachTimelineKey: firstBreach?.timelineKey ?? null,
      policyVersion: this.config.reserve.policyVersion,
      thresholdFraction,
      thresholdPercent: reservePercent,
      upperFinalMargin,
      upperPasses:
        finalPoint === undefined ? null : finalPoint.upperRemainingFraction >= thresholdFraction,
    };
  }

  private createTimeline(
    input: BatteryEstimationInput,
    baseConsumptionFraction: number,
    multipliers: Multiplier,
  ): readonly BatteryTimelinePoint[] {
    type Work = Readonly<{
      cumulativeDistanceMeters: number;
      durationSeconds: number;
      eventType: BatteryTimelinePoint['eventType'];
      latitude: number | null;
      longitude: number | null;
      segmentIndex: number | null;
      segmentType: BatteryTimelinePoint['segmentType'];
      waypointOrder: number | null;
      waypointType: BatteryTimelinePoint['waypointType'];
    }>;

    const calculation = input.inputSnapshot.calculation;
    const waypoints = new Map(
      input.inputSnapshot.route.waypoints.map((waypoint) => [waypoint.order, waypoint]),
    );
    const first = input.inputSnapshot.route.waypoints[0];
    if (first === undefined) {
      throw new BatteryEstimationError('BATTERY_TIMELINE_INVALID', 'Home waypoint is required.');
    }

    const work: Work[] = [
      {
        cumulativeDistanceMeters: 0,
        durationSeconds: 0,
        eventType: 'MISSION_START',
        latitude: first.latitude,
        longitude: first.longitude,
        segmentIndex: null,
        segmentType: null,
        waypointOrder: first.order,
        waypointType: first.type,
      },
    ];
    let previousElapsedSeconds = 0;
    let previousDistanceMeters = 0;
    for (const segment of calculation.segments) {
      if (segment.type === 'RETURN_HOME') {
        work.push({
          cumulativeDistanceMeters: previousDistanceMeters,
          durationSeconds: 0,
          eventType: 'RETURN_HOME_START',
          latitude: segment.from.latitude,
          longitude: segment.from.longitude,
          segmentIndex: segment.index,
          segmentType: segment.type,
          waypointOrder: segment.from.order,
          waypointType: segment.from.type,
        });
        work.push({
          cumulativeDistanceMeters: segment.cumulativeDistanceMeters,
          durationSeconds: segment.travelSeconds,
          eventType: 'RETURN_HOME_COMPLETE',
          latitude: segment.to.latitude,
          longitude: segment.to.longitude,
          segmentIndex: segment.index,
          segmentType: segment.type,
          waypointOrder: segment.to.order,
          waypointType: segment.to.type,
        });
        work.push({
          cumulativeDistanceMeters: segment.cumulativeDistanceMeters,
          durationSeconds: 0,
          eventType: 'MISSION_COMPLETE',
          latitude: segment.to.latitude,
          longitude: segment.to.longitude,
          segmentIndex: segment.index,
          segmentType: segment.type,
          waypointOrder: segment.to.order,
          waypointType: segment.to.type,
        });
        previousElapsedSeconds = calculation.kpis.totalMissionSeconds;
        previousDistanceMeters = segment.cumulativeDistanceMeters;
        continue;
      }

      const waypoint = waypoints.get(segment.to.order);
      if (waypoint === undefined) {
        throw new BatteryEstimationError(
          'BATTERY_TIMELINE_INVALID',
          'Route calculation waypoint identity does not match the immutable snapshot.',
        );
      }
      work.push({
        cumulativeDistanceMeters: segment.cumulativeDistanceMeters,
        durationSeconds: segment.travelSeconds,
        eventType: 'WAYPOINT_ARRIVAL',
        latitude: segment.to.latitude,
        longitude: segment.to.longitude,
        segmentIndex: segment.index,
        segmentType: segment.type,
        waypointOrder: segment.to.order,
        waypointType: segment.to.type,
      });
      work.push({
        cumulativeDistanceMeters: segment.cumulativeDistanceMeters,
        durationSeconds: waypoint.hoverSeconds,
        eventType: 'WAYPOINT_HOVER_COMPLETE',
        latitude: segment.to.latitude,
        longitude: segment.to.longitude,
        segmentIndex: segment.index,
        segmentType: segment.type,
        waypointOrder: segment.to.order,
        waypointType: segment.to.type,
      });
      previousElapsedSeconds += segment.travelSeconds + waypoint.hoverSeconds;
      previousDistanceMeters = segment.cumulativeDistanceMeters;
    }

    const totalDuration = calculation.kpis.totalMissionSeconds;
    let elapsedSeconds = 0;
    let lowerConsumption = 0;
    let expectedConsumption = 0;
    let upperConsumption = 0;
    const points = work.map((entry, eventOrder) => {
      if (entry.durationSeconds < 0 || !Number.isFinite(entry.durationSeconds)) {
        throw new BatteryEstimationError(
          'BATTERY_TIMELINE_INVALID',
          'Timeline duration must be finite and non-negative.',
        );
      }
      elapsedSeconds += entry.durationSeconds;
      const durationShare = totalDuration === 0 ? 0 : entry.durationSeconds / totalDuration;
      lowerConsumption += baseConsumptionFraction * multipliers.lower * durationShare;
      expectedConsumption += baseConsumptionFraction * multipliers.expected * durationShare;
      upperConsumption += baseConsumptionFraction * multipliers.upper * durationShare;
      const timelineKey = sha256CanonicalJson({
        analysisId: input.analysisId,
        eventOrder,
        eventType: entry.eventType,
        routeVersion: input.inputSnapshot.route.routeVersion,
        segmentIndex: entry.segmentIndex,
        waypointOrder: entry.waypointOrder,
      });
      return this.timelinePoint(
        input,
        entry,
        eventOrder,
        timelineKey,
        elapsedSeconds,
        lowerConsumption,
        expectedConsumption,
        upperConsumption,
      );
    });
    if (points.length === 0 || previousElapsedSeconds < 0 || previousDistanceMeters < 0) {
      throw new BatteryEstimationError('BATTERY_TIMELINE_INVALID', 'Timeline is empty or invalid.');
    }
    const final = points.at(-1);
    if (
      final === undefined ||
      Math.abs(
        final.expectedCumulativeConsumptionFraction -
          baseConsumptionFraction * multipliers.expected,
      ) > 0.000001 ||
      Math.abs(
        final.upperCumulativeConsumptionFraction - baseConsumptionFraction * multipliers.upper,
      ) > 0.000001
    ) {
      throw new BatteryEstimationError(
        'BATTERY_TIMELINE_INVALID',
        'Timeline consumption must match the scenario total.',
      );
    }
    return points;
  }

  private timelinePoint(
    input: BatteryEstimationInput,
    entry: Readonly<{
      cumulativeDistanceMeters: number;
      eventType: BatteryTimelinePoint['eventType'];
      latitude: number | null;
      longitude: number | null;
      segmentIndex: number | null;
      segmentType: BatteryTimelinePoint['segmentType'];
      waypointOrder: number | null;
      waypointType: BatteryTimelinePoint['waypointType'];
    }>,
    eventOrder: number,
    timelineKey: string,
    elapsedSeconds: number,
    lowerConsumption: number,
    expectedConsumption: number,
    upperConsumption: number,
  ): BatteryTimelinePoint {
    const capacity =
      input.inputSnapshot.battery.nominalCapacityMilliampHours === null
        ? null
        : input.inputSnapshot.battery.nominalCapacityMilliampHours *
          (input.inputSnapshot.battery.healthPercent / 100);
    return {
      cumulativeDistanceMeters: entry.cumulativeDistanceMeters,
      cumulativeElapsedSeconds: elapsedSeconds,
      eventOrder,
      eventType: entry.eventType,
      expectedCumulativeConsumptionFraction: expectedConsumption,
      expectedRemainingFraction: 1 - expectedConsumption,
      expectedRemainingMilliampHours:
        capacity === null ? null : capacity * (1 - expectedConsumption),
      latitude: entry.latitude,
      longitude: entry.longitude,
      lowerCumulativeConsumptionFraction: lowerConsumption,
      lowerRemainingFraction: 1 - lowerConsumption,
      lowerRemainingMilliampHours: capacity === null ? null : capacity * (1 - lowerConsumption),
      segmentIndex: entry.segmentIndex,
      segmentType: entry.segmentType,
      timelineKey,
      upperCumulativeConsumptionFraction: upperConsumption,
      upperRemainingFraction: 1 - upperConsumption,
      upperRemainingMilliampHours: capacity === null ? null : capacity * (1 - upperConsumption),
      waypointOrder: entry.waypointOrder,
      waypointType: entry.waypointType,
    };
  }

  private blockers(
    scenarios: BatteryConsumptionEstimate['scenarios'] & object,
    timeline: readonly BatteryTimelinePoint[],
    reserve: BatteryConsumptionEstimate['reserve'],
  ): BatteryConsumptionEstimate['blockers'] {
    const capacityPoint =
      timeline.find((point) => point.upperRemainingFraction <= 0) ?? timeline.at(-1);
    const blockers: BatteryConsumptionEstimate['blockers'][number][] = [];
    if (scenarios.upper.consumptionFraction > 1 && capacityPoint !== undefined) {
      blockers.push({
        code: SAFETY_FINDING_CODES.BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY,
        message: 'The upper battery estimate exceeds the usable battery capacity.',
        recommendation:
          'Reduce route distance, hover time, payload, or choose a healthier battery and run a new analysis.',
        timelineKey: capacityPoint.timelineKey,
      });
    }
    if (!reserve.upperPasses && reserve.firstBreachTimelineKey !== null) {
      blockers.push({
        code: SAFETY_FINDING_CODES.BATTERY_RETURN_RESERVE_NOT_MET,
        message: 'The upper battery estimate does not retain the configured return reserve.',
        recommendation:
          'Reduce the reserve target, route distance, or hover time, or choose a suitable battery, then run a new analysis.',
        timelineKey: reserve.firstBreachTimelineKey,
      });
    }
    return blockers;
  }

  private confidence(
    input: BatteryEstimationInput,
    confidenceInputs: BatteryConsumptionEstimate['confidenceInputs'],
    factors: BatteryConsumptionEstimate['factors'],
    timeline: readonly BatteryTimelinePoint[],
  ): BatteryConsumptionEstimate['confidence'] {
    const basisAvailable = input.inputSnapshot.calculation.kpis.totalMissionSeconds >= 0;
    if (!basisAvailable) {
      return {
        components: { basis: null },
        level: 'UNAVAILABLE',
        reasons: ['BATTERY_BASIS_UNAVAILABLE'],
        score: null,
        version: BATTERY_CONFIDENCE_VERSION,
      };
    }
    let score = 100;
    const components: Record<string, number | null> = { basis: 100 };
    const reasons: string[] = [];
    if (input.inputSnapshot.battery.nominalCapacityMilliampHours === null) {
      score -= this.config.confidence.missingCapacityPenalty;
      reasons.push('NOMINAL_CAPACITY_UNAVAILABLE');
    }
    if (!confidenceInputs.payloadKnown) {
      score -= this.config.confidence.unknownPayloadPenalty;
      reasons.push('PAYLOAD_UNAVAILABLE');
    }
    if (!confidenceInputs.climbDataAvailable) reasons.push('CLIMB_DATA_UNAVAILABLE');
    if (confidenceInputs.factorCapApplied) {
      score -= this.config.confidence.factorCapPenalty;
      reasons.push('FACTOR_CAP_APPLIED');
    }
    if (confidenceInputs.weatherCoverage === 'UNAVAILABLE') {
      score -= this.config.confidence.missingWeatherPenalty;
      reasons.push('WEATHER_UNAVAILABLE');
    } else if (confidenceInputs.weatherCoverage === 'PARTIAL') {
      score -= this.config.confidence.partialWeatherPenalty;
      reasons.push('WEATHER_PARTIAL');
    }
    if (confidenceInputs.weatherFreshness === 'STALE') {
      score -= this.config.confidence.staleWeatherPenalty;
      reasons.push('WEATHER_STALE');
    }
    if (confidenceInputs.weatherConfidenceScore !== null) {
      const penalty = Math.round(
        (100 - confidenceInputs.weatherConfidenceScore) *
          this.config.confidence.weatherScorePenaltyRatio,
      );
      score -= penalty;
      components.weatherScorePenalty = penalty;
      if (penalty > 0) reasons.push('WEATHER_CONFIDENCE_REDUCED');
    }
    if (!confidenceInputs.routeTimelineComplete || timeline.length === 0) {
      reasons.push('ROUTE_TIMELINE_INCOMPLETE');
      return {
        components: { ...components, routeTimeline: 0 },
        level: 'UNAVAILABLE',
        reasons,
        score: null,
        version: BATTERY_CONFIDENCE_VERSION,
      };
    }
    components.weather = confidenceInputs.weatherConfidenceScore;
    components.factorCaps = confidenceInputs.factorCapApplied ? 0 : 100;
    score = Math.max(0, Math.min(100, Math.round(score)));
    return {
      components,
      level: score >= 80 ? 'HIGH' : score >= 55 ? 'MEDIUM' : 'LOW',
      reasons: reasons.length === 0 ? ['COMPLETE_MVP_INPUTS'] : reasons,
      score,
      version: BATTERY_CONFIDENCE_VERSION,
    };
  }

  private assertInput(input: BatteryEstimationInput): void {
    if (input.analysisId.trim().length === 0) {
      throw new BatteryEstimationError(
        'BATTERY_ESTIMATION_INPUT_INVALID',
        'Analysis identifier is required for an immutable battery estimate.',
      );
    }
    if (
      input.weather !== null &&
      input.weather !== undefined &&
      input.weather.sourceAnalysisId !== input.analysisId
    ) {
      throw new BatteryEstimationError(
        'BATTERY_ESTIMATION_INPUT_INVALID',
        'Weather input must belong to the same immutable analysis attempt.',
      );
    }
    const mission = input.inputSnapshot.calculation.kpis;
    for (const [value, name] of [
      [mission.totalMissionSeconds, 'totalMissionSeconds'],
      [mission.totalTravelSeconds, 'totalTravelSeconds'],
      [mission.totalHoverSeconds, 'totalHoverSeconds'],
      [mission.returnTravelSeconds, 'returnTravelSeconds'],
    ] as const) {
      assertFinite(value, name);
      if (value < 0) {
        throw new BatteryEstimationError(
          'BATTERY_ESTIMATION_INPUT_INVALID',
          `${name} cannot be negative.`,
        );
      }
    }
    if (mission.totalMissionSeconds > this.config.base.maximumMissionDurationSeconds) {
      throw new BatteryEstimationError(
        'BATTERY_ESTIMATION_INPUT_INVALID',
        'Mission duration exceeds the supported battery formula limit.',
      );
    }
  }

  private basis(input: BatteryEstimationInput): BatteryBasis {
    const battery = input.inputSnapshot.battery;
    const healthPercent = battery.healthPercent;
    assertFinite(healthPercent, 'battery healthPercent', 'BATTERY_HEALTH_INVALID');
    if (healthPercent < 0 || healthPercent > 100) {
      throw new BatteryEstimationError(
        'BATTERY_HEALTH_INVALID',
        'Battery health must be within 0 to 100 percent.',
      );
    }

    const nominalCapacityMilliampHours = battery.nominalCapacityMilliampHours;
    if (
      nominalCapacityMilliampHours !== null &&
      (!Number.isFinite(nominalCapacityMilliampHours) || nominalCapacityMilliampHours < 0)
    ) {
      throw new BatteryEstimationError(
        'BATTERY_ESTIMATION_INPUT_INVALID',
        'Battery nominal capacity cannot be negative.',
      );
    }
    const nominalFlightMinutes = Number(
      battery.effectiveSpecifications.flightTimeBasis.nominalMinutes,
    );
    if (!Number.isFinite(nominalFlightMinutes) || nominalFlightMinutes <= 0) {
      return {
        baseConsumptionFraction: null,
        basisType: 'UNAVAILABLE',
        healthPercent,
        nominalCapacityMilliampHours,
        nominalFlightTimeSeconds: null,
        usableCapacityMilliampHours:
          nominalCapacityMilliampHours === null
            ? null
            : nominalCapacityMilliampHours * (healthPercent / 100),
        usableFlightTimeSeconds: null,
      };
    }
    const nominalFlightTimeSeconds = nominalFlightMinutes * 60;
    const usableFlightTimeSeconds = nominalFlightTimeSeconds * (healthPercent / 100);
    const usableCapacityMilliampHours =
      nominalCapacityMilliampHours === null
        ? null
        : nominalCapacityMilliampHours * (healthPercent / 100);
    if (
      usableFlightTimeSeconds <= 0 ||
      healthPercent < this.config.base.minimumUsableHealthPercent
    ) {
      return {
        baseConsumptionFraction: null,
        basisType: 'UNAVAILABLE',
        healthPercent,
        nominalCapacityMilliampHours,
        nominalFlightTimeSeconds,
        usableCapacityMilliampHours,
        usableFlightTimeSeconds,
      };
    }
    const baseConsumptionFraction =
      input.inputSnapshot.calculation.kpis.totalMissionSeconds / usableFlightTimeSeconds;
    assertFinite(
      baseConsumptionFraction,
      'baseConsumptionFraction',
      'BATTERY_ESTIMATION_NUMERIC_INVALID',
    );
    return {
      baseConsumptionFraction,
      basisType:
        nominalCapacityMilliampHours === null ? 'NOMINAL_FLIGHT_TIME' : 'CAPACITY_AND_FLIGHT_TIME',
      healthPercent,
      nominalCapacityMilliampHours,
      nominalFlightTimeSeconds,
      usableCapacityMilliampHours,
      usableFlightTimeSeconds,
    };
  }

  private windFactor(
    weather: BatteryWeatherInput | null | undefined,
  ): BatteryConsumptionEstimate['factors']['wind'] {
    if (weather === null || weather === undefined || weather.coverageStatus === 'UNAVAILABLE') {
      return {
        assumptions: [
          'Weather was unavailable; expected wind is neutral and the upper band is widened.',
        ],
        expectedMultiplier: 1,
        lowerMultiplier: 1,
        reasonCodes: ['WEATHER_UNAVAILABLE'],
        sourceInputs: {
          availableGustSampleCount: 0,
          availableSustainedSampleCount: 0,
          weightedSustainedWindMps: null,
          worstGustMps: null,
          worstSustainedWindMps: null,
        },
        status: 'unavailable',
        upperMultiplier: this.config.wind.missingWeatherUpperFactor,
      };
    }
    const samples = weather.samples;
    const weightedSustainedWindMps = weightedAverage(
      samples,
      (sample) => sample.sustainedWindMetersPerSecond,
    );
    const worstSustainedWindMps = maximum(samples, (sample) => sample.sustainedWindMetersPerSecond);
    const worstGustMps = maximum(samples, (sample) => sample.gustMetersPerSecond);
    const availableSustainedSampleCount = countAvailable(
      samples,
      (sample) => sample.sustainedWindMetersPerSecond,
    );
    const availableGustSampleCount = countAvailable(
      samples,
      (sample) => sample.gustMetersPerSecond,
    );
    if (weightedSustainedWindMps === null || worstSustainedWindMps === null) {
      return this.windFactor({ ...weather, coverageStatus: 'UNAVAILABLE', samples: [] });
    }
    const penalty = (windMps: number): number => {
      const {
        moderateThresholdMps,
        neutralThresholdMps,
        strongThresholdMps,
        sustainedWindWeightPerMps,
      } = this.config.wind;
      if (windMps <= neutralThresholdMps) return 0;
      if (windMps <= moderateThresholdMps)
        return (windMps - neutralThresholdMps) * sustainedWindWeightPerMps;
      const moderate = (moderateThresholdMps - neutralThresholdMps) * sustainedWindWeightPerMps;
      if (windMps <= strongThresholdMps)
        return moderate + (windMps - moderateThresholdMps) * sustainedWindWeightPerMps * 1.25;
      const strong =
        moderate + (strongThresholdMps - moderateThresholdMps) * sustainedWindWeightPerMps * 1.25;
      return strong + (windMps - strongThresholdMps) * sustainedWindWeightPerMps * 1.75;
    };
    const lower = capped(
      1 +
        penalty(
          Math.min(
            ...samples.flatMap((sample) =>
              sample.sustainedWindMetersPerSecond === null
                ? []
                : [sample.sustainedWindMetersPerSecond],
            ),
          ),
        ),
      this.config.wind.maximumFactor,
    );
    const expected = capped(1 + penalty(weightedSustainedWindMps), this.config.wind.maximumFactor);
    const gustPenalty =
      worstGustMps === null
        ? this.config.wind.missingGustUpperPenalty
        : Math.max(0, worstGustMps - worstSustainedWindMps) * this.config.wind.gustWeightPerMps;
    const upper = capped(
      1 + penalty(worstSustainedWindMps) + gustPenalty,
      this.config.wind.maximumFactor,
    );
    const partial =
      weather.coverageStatus === 'PARTIAL' || availableGustSampleCount !== samples.length;
    const stale = weather.freshnessStatus === 'STALE';
    const adjustedUpper = capped(
      upper.value *
        (partial ? this.config.wind.partialWeatherUpperFactor : 1) *
        (stale ? this.config.wind.staleWeatherUpperFactor : 1),
      this.config.wind.maximumFactor,
    );
    return {
      assumptions: [
        'Wind uses duration-weighted sustained samples and worst sustained or gust conditions for the upper band.',
      ],
      expectedMultiplier: expected.value,
      lowerMultiplier: lower.value,
      reasonCodes: uniqueCodes([
        ...(partial ? ['WEATHER_PARTIAL'] : []),
        ...(stale ? ['WEATHER_STALE'] : []),
        ...(worstGustMps === null ? ['WIND_GUST_UNAVAILABLE'] : []),
        ...(lower.applied || expected.applied || upper.applied || adjustedUpper.applied
          ? ['FACTOR_CAP_APPLIED']
          : []),
      ]),
      sourceInputs: {
        availableGustSampleCount,
        availableSustainedSampleCount,
        weightedSustainedWindMps,
        worstGustMps,
        worstSustainedWindMps,
      },
      status: partial ? 'partial' : expected.value === 1 ? 'neutral' : 'applied',
      upperMultiplier: adjustedUpper.value,
    };
  }

  private temperatureFactor(
    weather: BatteryWeatherInput | null | undefined,
  ): BatteryConsumptionEstimate['factors']['temperature'] {
    const unavailable = (): BatteryConsumptionEstimate['factors']['temperature'] => ({
      assumptions: [
        'Temperature was unavailable; expected efficiency is neutral and the upper band is widened.',
      ],
      expectedMultiplier: 1,
      lowerMultiplier: 1,
      reasonCodes: ['TEMPERATURE_UNAVAILABLE'],
      sourceInputs: {
        availableSampleCount: 0,
        weightedTemperatureCelsius: null,
        worstTemperatureCelsius: null,
      },
      status: 'unavailable',
      upperMultiplier: this.config.temperature.missingTemperatureUpperFactor,
    });
    if (weather === null || weather === undefined || weather.coverageStatus === 'UNAVAILABLE')
      return unavailable();
    const weightedTemperatureCelsius = weightedAverage(
      weather.samples,
      (sample) => sample.temperatureCelsius,
    );
    if (weightedTemperatureCelsius === null) return unavailable();
    const temperatures = weather.samples.flatMap((sample) =>
      sample.temperatureCelsius === null ? [] : [sample.temperatureCelsius],
    );
    const distanceFromNeutral = (temperature: number): number =>
      temperature < this.config.temperature.neutralMinimumCelsius
        ? (this.config.temperature.neutralMinimumCelsius - temperature) *
          this.config.temperature.coldPenaltyPerDegree
        : temperature > this.config.temperature.neutralMaximumCelsius
          ? (temperature - this.config.temperature.neutralMaximumCelsius) *
            this.config.temperature.hotPenaltyPerDegree
          : 0;
    const worstTemperatureCelsius = temperatures.reduce((worst, value) =>
      distanceFromNeutral(value) > distanceFromNeutral(worst) ? value : worst,
    );
    const expected = capped(
      1 + distanceFromNeutral(weightedTemperatureCelsius),
      this.config.temperature.maximumFactor,
    );
    const lower = capped(
      1 +
        Math.min(
          distanceFromNeutral(weightedTemperatureCelsius),
          ...temperatures.map(distanceFromNeutral),
        ),
      this.config.temperature.maximumFactor,
    );
    const upper = capped(
      1 + distanceFromNeutral(worstTemperatureCelsius),
      this.config.temperature.maximumFactor,
    );
    const partial =
      weather.coverageStatus === 'PARTIAL' || temperatures.length !== weather.samples.length;
    const adjustedUpper = capped(
      upper.value * (partial ? this.config.temperature.missingTemperatureUpperFactor : 1),
      this.config.temperature.maximumFactor,
    );
    return {
      assumptions: [
        'Temperature uses a versioned MVP battery-efficiency heuristic, not a manufacturer chemistry or operating-range model.',
      ],
      expectedMultiplier: expected.value,
      lowerMultiplier: lower.value,
      reasonCodes: uniqueCodes([
        ...(partial ? ['TEMPERATURE_PARTIAL'] : []),
        ...(lower.applied || expected.applied || upper.applied || adjustedUpper.applied
          ? ['FACTOR_CAP_APPLIED']
          : []),
      ]),
      sourceInputs: {
        availableSampleCount: temperatures.length,
        weightedTemperatureCelsius,
        worstTemperatureCelsius,
      },
      status: partial ? 'partial' : expected.value === 1 ? 'neutral' : 'applied',
      upperMultiplier: adjustedUpper.value,
    };
  }

  private payloadFactor(
    payload: BatteryPayloadInput | null,
  ): BatteryConsumptionEstimate['factors']['payload'] {
    const sourceInputs = {
      massGrams: payload?.massGrams ?? null,
      referencePayloadGrams: payload?.referencePayloadGrams ?? null,
    };
    if (payload === null || payload.massGrams === null || payload.referencePayloadGrams === null) {
      return {
        assumptions: ['Payload is unknown and is not replaced with an invented payload value.'],
        expectedMultiplier: 1,
        lowerMultiplier: 1,
        reasonCodes: ['PAYLOAD_UNAVAILABLE'],
        sourceInputs,
        status: 'unavailable',
        upperMultiplier: this.config.payload.unknownPayloadUpperFactor,
      };
    }
    assertFinite(payload.massGrams, 'payload massGrams', 'BATTERY_FACTOR_INPUT_INVALID');
    assertFinite(
      payload.referencePayloadGrams,
      'payload referencePayloadGrams',
      'BATTERY_FACTOR_INPUT_INVALID',
    );
    if (payload.massGrams < 0 || payload.referencePayloadGrams <= 0) {
      throw new BatteryEstimationError(
        'BATTERY_FACTOR_INPUT_INVALID',
        'Payload inputs must be non-negative with a positive reference payload.',
      );
    }
    const ratio = payload.massGrams / payload.referencePayloadGrams;
    if (ratio > this.config.payload.maximumPayloadRatio) {
      throw new BatteryEstimationError(
        'BATTERY_FACTOR_INPUT_INVALID',
        'Payload exceeds the configured supported payload ratio.',
      );
    }
    const factor = capped(
      1 + ratio * this.config.payload.weightPerPayloadRatio,
      this.config.payload.maximumFactor,
    );
    return {
      assumptions: ['Payload uses a bounded linear ratio against an immutable reference payload.'],
      expectedMultiplier: factor.value,
      lowerMultiplier: factor.value,
      reasonCodes: factor.applied ? ['FACTOR_CAP_APPLIED'] : [],
      sourceInputs,
      status: factor.value === 1 ? 'neutral' : 'applied',
      upperMultiplier: factor.value,
    };
  }

  private climbFactor(
    input: BatteryEstimationInput,
  ): BatteryConsumptionEstimate['factors']['climb'] {
    let totalPositiveGainMeters = 0;
    let maximumClimbRateMps: number | null = null;
    for (const segment of input.inputSnapshot.calculation.segments) {
      const gain = segment.to.altitudeMeters - segment.from.altitudeMeters;
      assertFinite(gain, 'planned altitude gain', 'BATTERY_FACTOR_INPUT_INVALID');
      assertFinite(segment.travelSeconds, 'segment travelSeconds', 'BATTERY_FACTOR_INPUT_INVALID');
      if (segment.travelSeconds < 0)
        throw new BatteryEstimationError(
          'BATTERY_FACTOR_INPUT_INVALID',
          'Segment travel duration cannot be negative.',
        );
      if (gain > 0) {
        totalPositiveGainMeters += gain;
        if (segment.travelSeconds > 0) {
          const rate = gain / segment.travelSeconds;
          maximumClimbRateMps =
            maximumClimbRateMps === null ? rate : Math.max(maximumClimbRateMps, rate);
        }
      }
    }
    const raw =
      1 +
      (totalPositiveGainMeters / this.config.climb.referencePositiveGainMeters) *
        this.config.climb.weightPerReferenceGain +
      (maximumClimbRateMps ?? 0) * this.config.climb.climbRateWeightPerMps;
    const expected = capped(raw, this.config.climb.maximumFactor);
    const lower = capped(
      1 +
        (totalPositiveGainMeters / this.config.climb.referencePositiveGainMeters) *
          this.config.climb.weightPerReferenceGain *
          0.75,
      this.config.climb.maximumFactor,
    );
    const upper = capped(
      1 +
        (totalPositiveGainMeters / this.config.climb.referencePositiveGainMeters) *
          this.config.climb.weightPerReferenceGain *
          1.25 +
        (maximumClimbRateMps ?? 0) * this.config.climb.climbRateWeightPerMps,
      this.config.climb.maximumFactor,
    );
    return {
      assumptions: [
        'Only positive planned altitude gain is penalized; descent is not treated as regenerative energy.',
      ],
      expectedMultiplier: expected.value,
      lowerMultiplier: lower.value,
      reasonCodes: lower.applied || expected.applied || upper.applied ? ['FACTOR_CAP_APPLIED'] : [],
      sourceInputs: {
        maximumClimbRateMps,
        segmentCount: input.inputSnapshot.calculation.segments.length,
        totalPositiveGainMeters,
      },
      status: totalPositiveGainMeters === 0 ? 'neutral' : 'applied',
      upperMultiplier: upper.value,
    };
  }

  private combine(
    factors: BatteryConsumptionEstimate['factors'],
  ): Multiplier & Readonly<{ capApplied: boolean }> {
    const raw: Multiplier = {
      expected:
        factors.wind.expectedMultiplier *
        factors.temperature.expectedMultiplier *
        factors.payload.expectedMultiplier *
        factors.climb.expectedMultiplier *
        this.config.scenarioBands.expectedMultiplier,
      lower:
        factors.wind.lowerMultiplier *
        factors.temperature.lowerMultiplier *
        factors.payload.lowerMultiplier *
        factors.climb.lowerMultiplier *
        this.config.scenarioBands.lowerMultiplier,
      upper:
        factors.wind.upperMultiplier *
        factors.temperature.upperMultiplier *
        factors.payload.upperMultiplier *
        factors.climb.upperMultiplier *
        this.config.scenarioBands.upperMultiplier,
    };
    const lower = capped(raw.lower, this.config.combinedMaximumFactor);
    const expected = capped(raw.expected, this.config.combinedMaximumFactor);
    const upper = capped(raw.upper, this.config.combinedMaximumFactor);
    return {
      capApplied: lower.applied || expected.applied || upper.applied,
      expected: expected.value,
      lower: lower.value,
      upper: upper.value,
    };
  }
}
