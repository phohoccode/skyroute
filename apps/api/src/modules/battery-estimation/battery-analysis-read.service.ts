import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { BATTERY_FINDING_METADATA_VERSION } from './battery-analysis-persistence.service';
import { AnalysisBatteryEstimate } from './entities/analysis-battery-estimate.entity';
import { AnalysisBatteryTimelinePoint } from './entities/analysis-battery-timeline-point.entity';

function numberValue(value: string | null): number | null {
  if (value === null) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error('Invalid persisted battery number.');
  return number;
}

function percentageValue(value: number | null): number | null {
  return value === null ? null : value * 100;
}

export type BatteryAnalysisTimelinePointResponse = Readonly<{
  cumulativeDistanceMeters: number;
  cumulativeElapsedSeconds: number;
  eventOrder: number;
  eventType: string;
  expectedCumulativeConsumptionFraction: number;
  expectedCumulativeConsumptionPercent: number;
  expectedRemainingFraction: number;
  expectedRemainingMilliampHours: number | null;
  expectedRemainingPercent: number;
  expectedReserveMarginFraction: number;
  expectedReserveMarginPercent: number;
  latitude: number | null;
  longitude: number | null;
  lowerCumulativeConsumptionFraction: number;
  lowerCumulativeConsumptionPercent: number;
  lowerRemainingFraction: number;
  lowerRemainingMilliampHours: number | null;
  lowerRemainingPercent: number;
  segmentIndex: number | null;
  segmentType: 'OUTBOUND' | 'RETURN_HOME' | null;
  timelineKey: string;
  upperCumulativeConsumptionFraction: number;
  upperCumulativeConsumptionPercent: number;
  upperRemainingFraction: number;
  upperRemainingMilliampHours: number | null;
  upperRemainingPercent: number;
  upperReserveMarginFraction: number;
  upperReserveMarginPercent: number;
  waypointOrder: number | null;
  waypointType: string | null;
}>;

export type BatteryAnalysisResponse = Readonly<{
  analysisId: string;
  routeVersion: number;
  outdated: boolean;
  status: string;
  estimate: Readonly<{
    formulaVersion: string;
    factorConfigVersion: string;
    factorConfigHash: string;
    distributionStrategyVersion: string;
    basisType: string;
    nominalFlightTimeSeconds: number | null;
    usableFlightTimeSeconds: number | null;
    nominalCapacityMilliampHours: number | null;
    usableCapacityMilliampHours: number | null;
    totalMissionSeconds: number;
    baseConsumptionFraction: number | null;
    scenarios: Readonly<{
      lower: Readonly<{
        consumptionFraction: number | null;
        consumptionPercent: number | null;
        finalRemainingFraction: number | null;
        finalRemainingPercent: number | null;
      }>;
      expected: Readonly<{
        consumptionFraction: number | null;
        consumptionPercent: number | null;
        finalRemainingFraction: number | null;
        finalRemainingPercent: number | null;
      }>;
      upper: Readonly<{
        consumptionFraction: number | null;
        consumptionPercent: number | null;
        finalRemainingFraction: number | null;
        finalRemainingPercent: number | null;
      }>;
    }>;
    reserve: Readonly<{
      policyVersion: string;
      percent: number;
      thresholdFraction: number;
      thresholdPercent: number;
      expectedMargin: number | null;
      expectedMarginPercent: number | null;
      upperMargin: number | null;
      upperMarginPercent: number | null;
      expectedPasses: boolean | null;
      upperPasses: boolean | null;
      capacityBreachTimelineKey: string | null;
      firstBreachTimelineKey: string | null;
    }>;
    factorBreakdown: Record<string, unknown>;
    confidence: Readonly<{
      score: number | null;
      level: string;
      version: string;
      reasons: readonly string[];
      components: Record<string, number | null>;
    }>;
    reasonCodes: readonly string[];
    assumptions: readonly string[];
  } | null>;
  timeline: readonly BatteryAnalysisTimelinePointResponse[];
  findings: readonly Readonly<{
    code: string;
    severity: string;
    isBlocker: boolean;
    message: string;
    recommendation: string | null;
    timelineKey: string | null;
    sourceMetadata: RiskFinding['sourceMetadata'];
  }>[];
}>;

@Injectable()
export class BatteryAnalysisReadService {
  public constructor(private readonly dataSource: DataSource) {}

  public async getOwned(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<BatteryAnalysisResponse> {
    const analysis = await this.dataSource
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .getOne();
    if (analysis === null) throw new FlightPlanNotFoundException();

    const estimate = await this.dataSource.getRepository(AnalysisBatteryEstimate).findOne({
      where: { flightAnalysisId: analysis.id },
    });
    const points = await this.dataSource.getRepository(AnalysisBatteryTimelinePoint).find({
      order: { eventOrder: 'ASC' },
      where: { flightAnalysisId: analysis.id },
    });
    const findings = await this.dataSource.getRepository(RiskFinding).find({
      order: { id: 'ASC' },
      where: {
        flightAnalysisId: analysis.id,
        findingMetadataVersion: BATTERY_FINDING_METADATA_VERSION,
      },
    });

    return {
      analysisId: analysis.id,
      estimate: estimate === null ? null : this.toEstimate(estimate),
      findings: findings.map((finding) => ({
        code: finding.code,
        isBlocker: finding.isBlocker,
        message: finding.message,
        recommendation: finding.recommendation,
        severity: finding.severity,
        sourceMetadata: finding.sourceMetadata,
        timelineKey: finding.locationMetadata?.timelineKey ?? null,
      })),
      outdated: analysis.routeVersion !== analysis.flightPlan.routeVersion,
      routeVersion: analysis.routeVersion,
      status: analysis.status,
      timeline: points.map((point) => {
        const expectedRemainingFraction = numberValue(point.expectedRemainingFraction);
        const lowerRemainingFraction = numberValue(point.lowerRemainingFraction);
        const upperRemainingFraction = numberValue(point.upperRemainingFraction);
        const reserveThresholdFraction =
          estimate === null ? 0 : Number(estimate.reserveThresholdFraction);

        if (
          expectedRemainingFraction === null ||
          lowerRemainingFraction === null ||
          upperRemainingFraction === null
        ) {
          throw new Error('Persisted battery timeline is incomplete.');
        }

        return {
          cumulativeDistanceMeters: numberValue(point.cumulativeDistanceMeters) ?? 0,
          cumulativeElapsedSeconds: numberValue(point.cumulativeElapsedSeconds) ?? 0,
          eventOrder: point.eventOrder,
          eventType: point.eventType,
          expectedCumulativeConsumptionFraction:
            numberValue(point.expectedCumulativeConsumptionFraction) ?? 0,
          expectedCumulativeConsumptionPercent:
            (numberValue(point.expectedCumulativeConsumptionFraction) ?? 0) * 100,
          expectedRemainingFraction,
          expectedRemainingMilliampHours: numberValue(point.expectedRemainingMilliampHours),
          expectedRemainingPercent: expectedRemainingFraction * 100,
          expectedReserveMarginFraction: expectedRemainingFraction - reserveThresholdFraction,
          expectedReserveMarginPercent:
            (expectedRemainingFraction - reserveThresholdFraction) * 100,
          latitude: numberValue(point.latitude),
          longitude: numberValue(point.longitude),
          lowerCumulativeConsumptionFraction:
            numberValue(point.lowerCumulativeConsumptionFraction) ?? 0,
          lowerCumulativeConsumptionPercent:
            (numberValue(point.lowerCumulativeConsumptionFraction) ?? 0) * 100,
          lowerRemainingFraction,
          lowerRemainingMilliampHours: numberValue(point.lowerRemainingMilliampHours),
          lowerRemainingPercent: lowerRemainingFraction * 100,
          segmentIndex: point.segmentIndex,
          segmentType: point.segmentType,
          timelineKey: point.timelineKey,
          upperCumulativeConsumptionFraction:
            numberValue(point.upperCumulativeConsumptionFraction) ?? 0,
          upperCumulativeConsumptionPercent:
            (numberValue(point.upperCumulativeConsumptionFraction) ?? 0) * 100,
          upperRemainingFraction,
          upperRemainingMilliampHours: numberValue(point.upperRemainingMilliampHours),
          upperRemainingPercent: upperRemainingFraction * 100,
          upperReserveMarginFraction: upperRemainingFraction - reserveThresholdFraction,
          upperReserveMarginPercent: (upperRemainingFraction - reserveThresholdFraction) * 100,
          waypointOrder: point.waypointOrder,
          waypointType: point.waypointType,
        };
      }),
    };
  }

  private toEstimate(
    estimate: AnalysisBatteryEstimate,
  ): NonNullable<BatteryAnalysisResponse['estimate']> {
    return {
      assumptions: estimate.assumptions,
      baseConsumptionFraction: numberValue(estimate.baseConsumptionFraction),
      basisType: estimate.basisType,
      confidence: {
        components: estimate.confidenceComponents,
        level: estimate.confidenceLevel,
        reasons: estimate.confidenceReasons,
        score: estimate.confidenceScore,
        version: estimate.confidenceVersion,
      },
      distributionStrategyVersion: estimate.distributionStrategyVersion,
      factorBreakdown: estimate.factorBreakdown,
      factorConfigHash: estimate.factorConfigHash,
      factorConfigVersion: estimate.factorConfigVersion,
      formulaVersion: estimate.formulaVersion,
      nominalCapacityMilliampHours: numberValue(estimate.nominalCapacityMilliampHours),
      nominalFlightTimeSeconds: numberValue(estimate.nominalFlightTimeSeconds),
      reasonCodes: estimate.reasonCodes,
      reserve: {
        expectedMargin: numberValue(estimate.expectedReserveMargin),
        expectedMarginPercent: percentageValue(numberValue(estimate.expectedReserveMargin)),
        expectedPasses: estimate.expectedReservePasses,
        capacityBreachTimelineKey: estimate.capacityBreachTimelineKey,
        firstBreachTimelineKey: estimate.firstBreachTimelineKey,
        percent: Number(estimate.reservePercent),
        policyVersion: estimate.reservePolicyVersion,
        thresholdFraction: Number(estimate.reserveThresholdFraction),
        thresholdPercent: Number(estimate.reserveThresholdFraction) * 100,
        upperMargin: numberValue(estimate.upperReserveMargin),
        upperMarginPercent: percentageValue(numberValue(estimate.upperReserveMargin)),
        upperPasses: estimate.upperReservePasses,
      },
      scenarios: {
        expected: {
          consumptionFraction: numberValue(estimate.expectedConsumptionFraction),
          consumptionPercent: percentageValue(numberValue(estimate.expectedConsumptionFraction)),
          finalRemainingFraction: numberValue(estimate.expectedFinalRemainingFraction),
          finalRemainingPercent: percentageValue(
            numberValue(estimate.expectedFinalRemainingFraction),
          ),
        },
        lower: {
          consumptionFraction: numberValue(estimate.lowerConsumptionFraction),
          consumptionPercent: percentageValue(numberValue(estimate.lowerConsumptionFraction)),
          finalRemainingFraction: numberValue(estimate.lowerFinalRemainingFraction),
          finalRemainingPercent: percentageValue(numberValue(estimate.lowerFinalRemainingFraction)),
        },
        upper: {
          consumptionFraction: numberValue(estimate.upperConsumptionFraction),
          consumptionPercent: percentageValue(numberValue(estimate.upperConsumptionFraction)),
          finalRemainingFraction: numberValue(estimate.upperFinalRemainingFraction),
          finalRemainingPercent: percentageValue(numberValue(estimate.upperFinalRemainingFraction)),
        },
      },
      totalMissionSeconds: Number(estimate.totalMissionSeconds),
      usableCapacityMilliampHours: numberValue(estimate.usableCapacityMilliampHours),
      usableFlightTimeSeconds: numberValue(estimate.usableFlightTimeSeconds),
    };
  }
}
