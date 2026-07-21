import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightAnalysisStatus } from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';

import type { FlightPlanId } from './dto/flight-plan-id.dto';
import type { FlightPlanReportQueryDto } from './dto/flight-plan.dto';
import type { FlightPlanReportResponse } from './dto/flight-plan-report.response';
import { FlightPlan } from './entities/flight-plan.entity';
import { FlightPlanNotFoundException } from './flight-plan.exceptions';
import { ReadyEligibilityService } from './ready-eligibility.service';

function asActionTarget(
  location: RiskFinding['locationMetadata'],
): FlightPlanReportResponse['findings'][number]['actionTarget'] {
  if (location === null || location === undefined) return null;
  const target = {
    ...(location.segmentIndex === undefined ? {} : { segmentIndex: location.segmentIndex }),
    ...(location.timelineKey === undefined ? {} : { timelineKey: location.timelineKey }),
    ...(location.waypointOrder === undefined ? {} : { waypointOrder: location.waypointOrder }),
  };

  return Object.keys(target).length === 0 ? null : target;
}

@Injectable()
export class FlightPlanReportService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly readyEligibility: ReadyEligibilityService,
  ) {}

  public async get(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
    query: FlightPlanReportQueryDto,
  ): Promise<FlightPlanReportResponse> {
    const plan = await this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .leftJoinAndSelect('flightPlan.userDrone', 'userDrone')
      .leftJoinAndSelect('flightPlan.battery', 'battery')
      .where('flightPlan.id = :id', { id })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .getOne();
    if (plan === null) throw new FlightPlanNotFoundException();

    const analysisRepository = this.dataSource.getRepository(FlightAnalysis);
    const analysis =
      query.analysisId === undefined
        ? await analysisRepository
            .createQueryBuilder('analysis')
            .where('analysis.flight_plan_id = :flightPlanId', { flightPlanId: plan.id })
            .andWhere('analysis.status = :status', { status: FlightAnalysisStatus.COMPLETED })
            .orderBy('analysis.created_at', 'DESC')
            .addOrderBy('analysis.id', 'DESC')
            .getOne()
        : await analysisRepository.findOne({
            where: { id: query.analysisId, flightPlanId: plan.id },
          });
    if (query.analysisId !== undefined && analysis === null)
      throw new FlightPlanNotFoundException();

    if (analysis === null) {
      return {
        analysis: null,
        disclaimers: [
          'No completed analysis is available. A flight plan must be analyzed before it can be marked ready.',
        ],
        findings: [],
        plan: this.toPlan(plan),
        providers: [],
        readyEligibility: { eligible: false, reasons: ['ANALYSIS_NOT_LATEST'] },
      };
    }

    const [evaluation, findings, providers, latest] = await Promise.all([
      this.dataSource.getRepository(AnalysisSafetyEvaluation).findOne({
        where: { flightAnalysisId: analysis.id },
      }),
      this.dataSource.getRepository(RiskFinding).find({
        where: { flightAnalysisId: analysis.id },
        order: { isBlocker: 'DESC', severity: 'DESC', createdAt: 'ASC' },
      }),
      this.dataSource.getRepository(AnalysisProviderSnapshot).find({
        where: { flightAnalysisId: analysis.id },
        order: { providerType: 'ASC', providerName: 'ASC' },
      }),
      analysisRepository
        .createQueryBuilder('latest')
        .where('latest.flight_plan_id = :flightPlanId', { flightPlanId: plan.id })
        .andWhere('latest.status = :status', { status: FlightAnalysisStatus.COMPLETED })
        .andWhere('latest.route_version = :routeVersion', { routeVersion: plan.routeVersion })
        .orderBy('latest.created_at', 'DESC')
        .addOrderBy('latest.id', 'DESC')
        .getOne(),
    ]);
    const eligibility = await this.readyEligibility.evaluate(
      this.dataSource.manager,
      plan,
      analysis.id,
    );
    const outdated = analysis.routeVersion !== plan.routeVersion;

    return {
      analysis: {
        completedAt: analysis.completedAt,
        confidenceLevel: evaluation?.confidenceLevel ?? null,
        confidenceReasons: evaluation?.confidenceReasons ?? [],
        confidenceScore: evaluation?.confidenceScore ?? null,
        id: analysis.id,
        isLatestApplicable: latest?.id === analysis.id,
        isOutdated: outdated,
        ruleSetVersion: evaluation?.ruleSetVersion ?? null,
        safetyScore: evaluation?.safetyScore ?? null,
        safetyStatus: evaluation?.safetyStatus ?? null,
      },
      disclaimers: [
        'Safety results support planning decisions and are not a guarantee of safe or lawful flight.',
        ...(outdated
          ? [
              'This report is outdated because the flight plan route or analysis inputs have changed.',
            ]
          : []),
      ],
      findings: findings.map((finding) => ({
        actionTarget: asActionTarget(finding.locationMetadata),
        code: finding.code,
        isBlocker: finding.isBlocker,
        location: asActionTarget(finding.locationMetadata),
        message: finding.message,
        recommendation: finding.recommendation,
        reasonCode: finding.code,
        severity: finding.severity,
        source: finding.sourceMetadata?.providerName ?? null,
      })),
      plan: this.toPlan(plan),
      providers: providers.map((provider) => ({
        expiresAt: provider.expiresAt,
        fetchedAt: provider.fetchedAt,
        forecastAt: provider.forecastAt,
        freshnessStatus: provider.freshnessStatus,
        name: provider.providerName,
        type: provider.providerType,
        version: provider.providerVersion,
      })),
      readyEligibility: { eligible: eligibility.eligible, reasons: eligibility.reasons },
    };
  }

  private toPlan(plan: FlightPlan): FlightPlanReportResponse['plan'] {
    return {
      batteryName: plan.battery.name,
      id: plan.id,
      name: plan.name,
      readyAt: plan.readyAt,
      routeVersion: plan.routeVersion,
      scheduledAt: plan.scheduledAt,
      status: plan.status,
      userDroneName: plan.userDrone.displayName,
    };
  }
}
