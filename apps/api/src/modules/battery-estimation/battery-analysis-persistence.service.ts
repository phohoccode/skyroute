import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import type { RiskFindingSourceMetadata } from '@api/modules/analyses/analysis-snapshot.contract';

import { BATTERY_FORMULA_VERSION } from './battery-formula.config';
import type { BatteryConsumptionEstimate, BatteryTimelinePoint } from './battery-estimation.types';
import {
  AnalysisBatteryEstimate,
  BatteryEstimateStatus,
} from './entities/analysis-battery-estimate.entity';

export const BATTERY_FINDING_METADATA_VERSION = 'battery-blockers-mvp-v1';

function decimal(value: number | null): string | null {
  return value === null ? null : value.toFixed(9);
}

function json<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

@Injectable()
export class BatteryAnalysisPersistenceService {
  public constructor(private readonly dataSource: DataSource) {}

  public async persist(analysisId: string, estimate: BatteryConsumptionEstimate): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(AnalysisBatteryEstimate);
      const existing = await repository.findOne({ where: { flightAnalysisId: analysisId } });
      if (existing !== null) return;

      const finalPoint = estimate.timeline.at(-1);
      const entity = repository.create({
        assumptions: estimate.assumptions,
        baseConsumptionFraction: decimal(estimate.base.baseConsumptionFraction),
        basisType: estimate.base.basisType,
        capacityBreachTimelineKey: estimate.reserve.capacityBreachTimelineKey,
        confidenceComponents: estimate.confidence.components,
        confidenceLevel: estimate.confidence.level,
        confidenceReasons: estimate.confidence.reasons,
        confidenceScore: estimate.confidence.score,
        confidenceVersion: estimate.confidence.version,
        distributionStrategyVersion: estimate.metadata.distributionStrategyVersion,
        expectedConsumptionFraction:
          estimate.scenarios?.expected.consumptionFraction.toFixed(9) ?? null,
        expectedFinalRemainingFraction: finalPoint?.expectedRemainingFraction.toFixed(9) ?? null,
        expectedReserveMargin: decimal(estimate.reserve.expectedFinalMargin),
        expectedReservePasses: estimate.reserve.expectedPasses,
        factorBreakdown: json(estimate.factors),
        factorConfigHash: estimate.metadata.factorConfigHash,
        factorConfigVersion: estimate.metadata.factorConfigVersion,
        firstBreachTimelineKey: estimate.reserve.firstBreachTimelineKey,
        flightAnalysisId: analysisId,
        formulaVersion: estimate.metadata.formulaVersion,
        lowerConsumptionFraction: estimate.scenarios?.lower.consumptionFraction.toFixed(9) ?? null,
        lowerFinalRemainingFraction: finalPoint?.lowerRemainingFraction.toFixed(9) ?? null,
        nominalCapacityMilliampHours: decimal(estimate.base.nominalCapacityMilliampHours),
        nominalFlightTimeSeconds: decimal(estimate.base.nominalFlightTimeSeconds),
        reasonCodes: estimate.reasonCodes,
        reservePercent: estimate.reserve.thresholdPercent.toFixed(2),
        reservePolicyVersion: estimate.reserve.policyVersion,
        reserveThresholdFraction: estimate.reserve.thresholdFraction.toFixed(6),
        status:
          estimate.status === 'AVAILABLE'
            ? BatteryEstimateStatus.AVAILABLE
            : BatteryEstimateStatus.UNAVAILABLE,
        totalMissionSeconds: estimate.base.totalMissionSeconds.toFixed(6),
        upperConsumptionFraction: estimate.scenarios?.upper.consumptionFraction.toFixed(9) ?? null,
        upperFinalRemainingFraction: finalPoint?.upperRemainingFraction.toFixed(9) ?? null,
        upperReserveMargin: decimal(estimate.reserve.upperFinalMargin),
        upperReservePasses: estimate.reserve.upperPasses,
        usableCapacityMilliampHours: decimal(estimate.base.usableCapacityMilliampHours),
        usableFlightTimeSeconds: decimal(estimate.base.usableFlightTimeSeconds),
      });
      await repository.save(entity);

      if (estimate.timeline.length > 0) {
        await this.persistTimeline(manager, analysisId, estimate.timeline);
      }
      if (estimate.blockers.length > 0) {
        await this.persistBlockers(manager, analysisId, estimate);
      }
    });
  }

  private async persistTimeline(
    manager: EntityManager,
    analysisId: string,
    points: readonly BatteryTimelinePoint[],
  ): Promise<void> {
    for (const point of points) {
      const columns = [
        'flight_analysis_id',
        'timeline_key',
        'event_order',
        'event_type',
        'segment_index',
        'segment_type',
        'waypoint_type',
        'waypoint_order',
        'cumulative_elapsed_seconds',
        'cumulative_distance_meters',
        'lower_cumulative_consumption_fraction',
        'expected_cumulative_consumption_fraction',
        'upper_cumulative_consumption_fraction',
        'lower_remaining_fraction',
        'expected_remaining_fraction',
        'upper_remaining_fraction',
        'lower_remaining_milliamp_hours',
        'expected_remaining_milliamp_hours',
        'upper_remaining_milliamp_hours',
        'latitude',
        'longitude',
        'location',
      ];
      const location =
        point.latitude === null || point.longitude === null
          ? null
          : `POINT(${point.longitude} ${point.latitude})`;
      const values = [
        analysisId,
        point.timelineKey,
        point.eventOrder,
        point.eventType,
        point.segmentIndex,
        point.segmentType,
        point.waypointType,
        point.waypointOrder,
        point.cumulativeElapsedSeconds.toFixed(6),
        point.cumulativeDistanceMeters.toFixed(6),
        point.lowerCumulativeConsumptionFraction.toFixed(9),
        point.expectedCumulativeConsumptionFraction.toFixed(9),
        point.upperCumulativeConsumptionFraction.toFixed(9),
        point.lowerRemainingFraction.toFixed(9),
        point.expectedRemainingFraction.toFixed(9),
        point.upperRemainingFraction.toFixed(9),
        decimal(point.lowerRemainingMilliampHours),
        decimal(point.expectedRemainingMilliampHours),
        decimal(point.upperRemainingMilliampHours),
        point.latitude?.toFixed(7) ?? null,
        point.longitude?.toFixed(7) ?? null,
      ];
      await manager.query(
        `INSERT INTO \`analysis_battery_timeline_points\` (\`${columns.slice(0, -1).join('`, `')}\`, \`location\`) VALUES (${columns
          .slice(0, -1)
          .map(() => '?')
          .join(', ')}, ${location === null ? 'NULL' : 'ST_SRID(ST_GeomFromText(?), 4326)'})`,
        location === null ? values : [...values, location],
      );
    }
  }

  private async persistBlockers(
    manager: EntityManager,
    analysisId: string,
    estimate: BatteryConsumptionEstimate,
  ): Promise<void> {
    const segments = await manager.getRepository(AnalysisSegment).find({
      where: { flightAnalysisId: analysisId },
    });
    const segmentsByIndex = new Map(segments.map((segment) => [segment.segmentIndex, segment]));
    const finalPoint = estimate.timeline.at(-1);
    for (const blocker of estimate.blockers) {
      const point = estimate.timeline.find(
        (timelinePoint) => timelinePoint.timelineKey === blocker.timelineKey,
      );
      if (point === undefined) continue;
      const segment =
        point.segmentIndex === null ? null : (segmentsByIndex.get(point.segmentIndex) ?? null);
      const sourceMetadata: RiskFindingSourceMetadata = {
        battery: {
          confidenceLevel: estimate.confidence.level,
          confidenceScore: estimate.confidence.score,
          factorConfigVersion: estimate.metadata.factorConfigVersion,
          formulaVersion: estimate.metadata.formulaVersion,
          reserveMargin: estimate.reserve.upperFinalMargin,
          reservePercent: estimate.reserve.thresholdPercent,
          timelineKey: point.timelineKey,
          upperConsumptionFraction: finalPoint?.upperCumulativeConsumptionFraction ?? null,
          upperRemainingFraction: point.upperRemainingFraction,
        },
        dataVersion: BATTERY_FINDING_METADATA_VERSION,
      };
      const locationMetadata = {
        locationKind: 'BATTERY_TIMELINE' as const,
        segmentIndex: point.segmentIndex ?? undefined,
        timelineKey: point.timelineKey,
        waypointOrder: point.waypointOrder ?? undefined,
      };
      const findingKey = sha256CanonicalJson({
        analysisId,
        code: blocker.code,
        formulaVersion: BATTERY_FORMULA_VERSION,
        reservePolicyVersion: estimate.reserve.policyVersion,
        timelineKey: point.timelineKey,
      });
      const pointWkt =
        point.latitude === null || point.longitude === null
          ? null
          : `POINT(${point.longitude} ${point.latitude})`;
      const values = [
        analysisId,
        segment?.id ?? null,
        blocker.code,
        findingKey,
        BATTERY_FINDING_METADATA_VERSION,
        'CRITICAL',
        true,
        blocker.message,
        blocker.recommendation,
        JSON.stringify(sourceMetadata),
        JSON.stringify(locationMetadata),
      ];
      await manager.query(
        `INSERT INTO \`risk_findings\` (\`flight_analysis_id\`, \`analysis_segment_id\`, \`code\`, \`finding_key\`, \`finding_metadata_version\`, \`severity\`, \`is_blocker\`, \`message\`, \`recommendation\`, \`source_metadata\`, \`location\`, \`location_metadata\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${pointWkt === null ? 'NULL' : 'ST_SRID(ST_GeomFromText(?), 4326)'}, ?)`,
        pointWkt === null ? values : [...values.slice(0, 10), pointWkt, values[10]],
      );
    }
  }
}
