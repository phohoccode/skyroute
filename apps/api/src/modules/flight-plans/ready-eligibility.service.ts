import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import {
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';

import { FlightPlan } from './entities/flight-plan.entity';
import { READY_TRANSITION_POLICY, type ReadyEligibilityReason } from './ready-transition.policy';

export type ReadyEligibility = Readonly<{
  analysis: FlightAnalysis | null;
  eligible: boolean;
  evaluation: AnalysisSafetyEvaluation | null;
  reasons: readonly ReadyEligibilityReason[];
}>;

function hasIncompleteCoverage(snapshot: AnalysisProviderSnapshot): boolean {
  const coverage = snapshot.coverageMetadata;

  return coverage?.status === 'PARTIAL' || coverage?.status === 'FAILED';
}

@Injectable()
export class ReadyEligibilityService {
  public async evaluate(
    manager: EntityManager,
    flightPlan: FlightPlan,
    analysisId: string,
    expectedInputHash?: string,
  ): Promise<ReadyEligibility> {
    const analysis = await manager.getRepository(FlightAnalysis).findOne({
      where: { id: analysisId, flightPlanId: flightPlan.id },
    });

    if (analysis === null) {
      return {
        analysis: null,
        eligible: false,
        evaluation: null,
        reasons: ['ANALYSIS_NOT_LATEST'],
      };
    }

    const evaluation = await manager.getRepository(AnalysisSafetyEvaluation).findOne({
      where: { flightAnalysisId: analysis.id },
    });
    const reasons: ReadyEligibilityReason[] = [];
    const latest = await manager
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .where('analysis.flight_plan_id = :flightPlanId', { flightPlanId: flightPlan.id })
      .andWhere('analysis.status = :status', { status: FlightAnalysisStatus.COMPLETED })
      .andWhere('analysis.route_version = :routeVersion', { routeVersion: flightPlan.routeVersion })
      .orderBy('analysis.created_at', 'DESC')
      .addOrderBy('analysis.id', 'DESC')
      .getOne();

    if (analysis.status !== FlightAnalysisStatus.COMPLETED || evaluation?.status !== 'COMPLETED') {
      reasons.push('ANALYSIS_NOT_COMPLETED');
    }
    if (latest?.id !== analysis.id) reasons.push('ANALYSIS_NOT_LATEST');
    if (analysis.routeVersion !== flightPlan.routeVersion) reasons.push('ANALYSIS_ROUTE_OUTDATED');
    if (
      analysis.inputSnapshot.route.flightPlanId !== flightPlan.id ||
      analysis.inputSnapshot.route.routeVersion !== flightPlan.routeVersion ||
      analysis.inputSnapshot.drone.id !== flightPlan.userDroneId ||
      analysis.inputSnapshot.battery.id !== flightPlan.batteryId ||
      analysis.inputSnapshot.route.reservePercent !== Number(flightPlan.reservePercent) ||
      new Date(analysis.inputSnapshot.route.scheduledAt).getTime() !==
        flightPlan.scheduledAt.getTime() ||
      (expectedInputHash !== undefined && analysis.inputHash !== expectedInputHash)
    ) {
      reasons.push('ANALYSIS_INPUT_OUTDATED');
    }
    if (
      analysis.safetyRuleSetHash === null ||
      analysis.safetyRuleSetHash !== evaluation?.ruleSetHash ||
      analysis.ruleVersion !== evaluation?.ruleSetVersion
    ) {
      reasons.push('ANALYSIS_RULE_VERSION_INVALID');
    }
    if (evaluation?.hasBlockers === true || (evaluation?.blockerCount ?? 0) > 0) {
      reasons.push('BLOCKING_FINDINGS_PRESENT');
    }
    if ((evaluation?.unresolvedCount ?? 0) > 0) reasons.push('UNRESOLVED_RULE_RESULTS');
    if (evaluation?.safetyStatus !== 'READY_CANDIDATE') {
      reasons.push('SAFETY_STATUS_NOT_READY_CANDIDATE');
    }
    if ((evaluation?.confidenceScore ?? 0) < READY_TRANSITION_POLICY.minimumSafetyConfidence) {
      reasons.push('SAFETY_CONFIDENCE_TOO_LOW');
    }

    const providers = await manager.getRepository(AnalysisProviderSnapshot).find({
      where: { flightAnalysisId: analysis.id },
    });
    const now = Date.now();
    for (const providerType of READY_TRANSITION_POLICY.requiredProviders) {
      const snapshots = providers.filter((snapshot) => snapshot.providerType === providerType);
      if (snapshots.length === 0) {
        reasons.push('PROVIDER_DATA_MISSING');
        continue;
      }
      if (
        snapshots.some(
          (snapshot) => snapshot.expiresAt !== null && snapshot.expiresAt.getTime() <= now,
        )
      ) {
        reasons.push('PROVIDER_DATA_EXPIRED');
      }
      if (
        snapshots.some((snapshot) => snapshot.freshnessStatus !== ProviderFreshnessStatus.FRESH)
      ) {
        reasons.push('PROVIDER_DATA_STALE');
      }
      if (snapshots.some(hasIncompleteCoverage)) reasons.push('PROVIDER_COVERAGE_INCOMPLETE');
    }

    const battery = await manager.getRepository(AnalysisBatteryEstimate).findOne({
      where: { flightAnalysisId: analysis.id },
    });
    if (
      battery === null ||
      battery.confidenceScore === null ||
      battery.confidenceScore < READY_TRANSITION_POLICY.minimumBatteryConfidence
    ) {
      reasons.push('BATTERY_CONFIDENCE_TOO_LOW');
    }
    if (battery?.upperReservePasses !== true) reasons.push('BATTERY_RESERVE_NOT_CONFIRMED');

    return { analysis, evaluation, eligible: reasons.length === 0, reasons };
  }
}
