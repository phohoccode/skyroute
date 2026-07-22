import { Injectable } from '@nestjs/common';
import { In, IsNull, type SelectQueryBuilder, DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';
import { SafetyRuleSet } from '@api/modules/safety-rules/entities/safety-rule-set.entity';
import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { BatteryStatus, UserDroneStatus } from '@api/modules/user-drones/entities/user-drone.enums';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import { User } from '@api/modules/users/entities/user.entity';

import {
  buildDashboardAlerts,
  DASHBOARD_POLICY,
  getDashboardPlanAction,
  getDashboardPlanDataState,
} from './dashboard-alert.policy';
import type { DashboardRecentPlan, DashboardResponse } from './dashboard.contract';
import { DashboardLoadFailedException } from './dashboard.exception';

type IdRow = Readonly<{ id: string }>;
type RecentDroneRow = Readonly<{
  activeBatteryCount: string;
  configurationLabel: string | null;
  displayName: string;
  id: string;
  isCustomConfiguration: number | string;
}>;
type BlockerCountRow = Readonly<{ count: string; flightAnalysisId: string }>;

function numericCount(value: string | undefined): number {
  const count = Number(value ?? 0);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

function activeBatteryQuery(query: SelectQueryBuilder<Battery>): SelectQueryBuilder<Battery> {
  return query
    .innerJoin('battery.userDrone', 'batteryDrone')
    .where('batteryDrone.status = :activeDroneStatus', {
      activeDroneStatus: UserDroneStatus.ACTIVE,
    })
    .andWhere('batteryDrone.archived_at IS NULL')
    .andWhere('battery.status = :activeBatteryStatus', {
      activeBatteryStatus: BatteryStatus.ACTIVE,
    })
    .andWhere('battery.archived_at IS NULL');
}

@Injectable()
export class DashboardService {
  public constructor(private readonly dataSource: DataSource) {}

  public async get(principal: AuthenticatedPrincipal): Promise<DashboardResponse> {
    try {
      return await this.load(principal);
    } catch (error) {
      if (error instanceof DashboardLoadFailedException) throw error;
      throw new DashboardLoadFailedException();
    }
  }

  private async load(principal: AuthenticatedPrincipal): Promise<DashboardResponse> {
    const generatedAt = new Date();
    const droneRepository = this.dataSource.getRepository(UserDrone);
    const batteryRepository = this.dataSource.getRepository(Battery);

    const [
      currentUser,
      recentPlans,
      activeDroneCount,
      customConfigurationCount,
      activeBatteryCount,
      dronesMissingBatteryCount,
      lowHealthBatteryCount,
      recentDrones,
    ] = await Promise.all([
      this.dataSource.getRepository(User).findOneBy({ id: principal.userId }),
      this.dataSource.getRepository(FlightPlan).find({
        relations: { userDrone: true },
        where: { archivedAt: IsNull(), ownerId: principal.userId },
        order: { updatedAt: 'DESC', id: 'DESC' },
        take: DASHBOARD_POLICY.recentPlanLimit,
      }),
      droneRepository.countBy({
        archivedAt: IsNull(),
        ownerId: principal.userId,
        status: UserDroneStatus.ACTIVE,
      }),
      droneRepository.countBy({
        archivedAt: IsNull(),
        isCustomConfiguration: true,
        ownerId: principal.userId,
        status: UserDroneStatus.ACTIVE,
      }),
      activeBatteryQuery(batteryRepository.createQueryBuilder('battery'))
        .andWhere('batteryDrone.owner_id = :ownerId', { ownerId: principal.userId })
        .getCount(),
      droneRepository
        .createQueryBuilder('drone')
        .where('drone.owner_id = :ownerId', { ownerId: principal.userId })
        .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
        .andWhere('drone.archived_at IS NULL')
        .andWhere((query) => {
          const activeBattery = query
            .subQuery()
            .select('1')
            .from(Battery, 'activeBattery')
            .where('activeBattery.user_drone_id = drone.id')
            .andWhere('activeBattery.status = :missingBatteryStatus')
            .andWhere('activeBattery.archived_at IS NULL')
            .getQuery();
          return `NOT EXISTS ${activeBattery}`;
        })
        .setParameter('missingBatteryStatus', BatteryStatus.ACTIVE)
        .getCount(),
      activeBatteryQuery(batteryRepository.createQueryBuilder('battery'))
        .andWhere('batteryDrone.owner_id = :ownerId', { ownerId: principal.userId })
        .andWhere('battery.health_percent < :healthThreshold', {
          healthThreshold: DASHBOARD_POLICY.lowBatteryHealthPercent,
        })
        .getCount(),
      droneRepository
        .createQueryBuilder('drone')
        .leftJoin('drone.droneModel', 'droneModel')
        .leftJoin(
          'drone.batteries',
          'battery',
          'battery.status = :batteryStatus AND battery.archived_at IS NULL',
          { batteryStatus: BatteryStatus.ACTIVE },
        )
        .select('drone.id', 'id')
        .addSelect('drone.display_name', 'displayName')
        .addSelect('drone.is_custom_configuration', 'isCustomConfiguration')
        .addSelect(
          "CONCAT(droneModel.manufacturer, ' ', droneModel.model_name)",
          'configurationLabel',
        )
        .addSelect('COUNT(battery.id)', 'activeBatteryCount')
        .where('drone.owner_id = :ownerId', { ownerId: principal.userId })
        .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
        .andWhere('drone.archived_at IS NULL')
        .groupBy('drone.id')
        .addGroupBy('drone.display_name')
        .addGroupBy('drone.is_custom_configuration')
        .addGroupBy('droneModel.manufacturer')
        .addGroupBy('droneModel.model_name')
        .orderBy('drone.updated_at', 'DESC')
        .addOrderBy('drone.id', 'DESC')
        .limit(DASHBOARD_POLICY.recentDroneLimit)
        .getRawMany<RecentDroneRow>(),
    ]);

    if (currentUser === null) throw new DashboardLoadFailedException();

    const latestAnalyses = await this.loadLatestAnalyses(recentPlans.map((plan) => plan.id));
    const analysisIds = latestAnalyses.map((analysis) => analysis.id);
    const [evaluations, providers, blockerRows, currentRuleSet] = await Promise.all([
      analysisIds.length === 0
        ? Promise.resolve([])
        : this.dataSource
            .getRepository(AnalysisSafetyEvaluation)
            .findBy({ flightAnalysisId: In(analysisIds) }),
      analysisIds.length === 0
        ? Promise.resolve([])
        : this.dataSource
            .getRepository(AnalysisProviderSnapshot)
            .findBy({ flightAnalysisId: In(analysisIds) }),
      analysisIds.length === 0
        ? Promise.resolve([])
        : this.dataSource
            .getRepository(RiskFinding)
            .createQueryBuilder('finding')
            .select('finding.flight_analysis_id', 'flightAnalysisId')
            .addSelect('COUNT(finding.id)', 'count')
            .where('finding.flight_analysis_id IN (:...analysisIds)', { analysisIds })
            .andWhere('finding.is_blocker = :isBlocker', { isBlocker: true })
            .groupBy('finding.flight_analysis_id')
            .getRawMany<BlockerCountRow>(),
      this.dataSource
        .getRepository(SafetyRuleSet)
        .createQueryBuilder('ruleSet')
        .where('ruleSet.status = :status', { status: 'PUBLISHED' })
        .andWhere('ruleSet.effective_from <= :now', { now: generatedAt })
        .andWhere('(ruleSet.effective_until IS NULL OR ruleSet.effective_until > :now)', {
          now: generatedAt,
        })
        .orderBy('ruleSet.effective_from', 'DESC')
        .addOrderBy('ruleSet.id', 'DESC')
        .getOne(),
    ]);

    const analysisByPlan = new Map(
      latestAnalyses.map((analysis) => [analysis.flightPlanId, analysis]),
    );
    const evaluationByAnalysis = new Map(
      evaluations.map((evaluation) => [evaluation.flightAnalysisId, evaluation]),
    );
    const providersByAnalysis = new Map<string, AnalysisProviderSnapshot[]>();
    for (const provider of providers) {
      const current = providersByAnalysis.get(provider.flightAnalysisId) ?? [];
      current.push(provider);
      providersByAnalysis.set(provider.flightAnalysisId, current);
    }
    const blockersByAnalysis = new Map(
      blockerRows.map((row) => [row.flightAnalysisId, numericCount(row.count)]),
    );

    const planContexts = recentPlans.map((plan) => {
      const analysis = analysisByPlan.get(plan.id) ?? null;
      return {
        analysis,
        blockerCount: analysis === null ? 0 : (blockersByAnalysis.get(analysis.id) ?? 0),
        currentRuleSetId: currentRuleSet?.id ?? null,
        evaluation: analysis === null ? null : (evaluationByAnalysis.get(analysis.id) ?? null),
        plan,
        providers: analysis === null ? [] : (providersByAnalysis.get(analysis.id) ?? []),
      };
    });
    const dashboardPlans = planContexts.map(
      ({ analysis, blockerCount, evaluation, plan, providers }) =>
        this.toRecentPlan(plan, analysis, evaluation ?? null, blockerCount, providers, generatedAt),
    );
    const latestDraft = recentPlans.find((plan) => plan.status === FlightPlanStatus.DRAFT);
    const canCreatePlan = activeDroneCount > 0 && activeBatteryCount > 0;

    return {
      alerts: buildDashboardAlerts(
        { activeDroneCount, dronesMissingBatteryCount, lowHealthBatteryCount },
        planContexts,
        generatedAt,
      ),
      currentUser: {
        displayName: currentUser.displayName,
        id: currentUser.id,
        role: currentUser.role,
      },
      droneSummary: {
        activeBatteryCount,
        activeDroneCount,
        customConfigurationCount,
        dronesMissingBatteryCount,
        lowHealthBatteryCount,
        recentDrones: recentDrones.map((drone) => ({
          activeBatteryCount: numericCount(drone.activeBatteryCount),
          configurationLabel:
            Number(drone.isCustomConfiguration) === 1
              ? 'User-provided configuration'
              : (drone.configurationLabel ?? 'Standard model'),
          displayName: drone.displayName,
          id: drone.id,
          source: Number(drone.isCustomConfiguration) === 1 ? 'CUSTOM' : 'STANDARD',
        })),
        standardConfigurationCount: activeDroneCount - customConfigurationCount,
      },
      generatedAt,
      policyVersion: DASHBOARD_POLICY.version,
      quickActions: [
        {
          code: 'CREATE_FLIGHT_PLAN',
          enabled: canCreatePlan,
          href: '/flight-plans/new',
          label: 'Create flight plan',
          reason: canCreatePlan ? null : 'Add an active drone and battery first.',
        },
        { code: 'ADD_DRONE', enabled: true, href: '/drones', label: 'Add drone', reason: null },
        {
          code: 'VIEW_FLIGHT_PLANS',
          enabled: true,
          href: '/flight-plans',
          label: 'View flight plans',
          reason: null,
        },
        { code: 'VIEW_DRONES', enabled: true, href: '/drones', label: 'View drones', reason: null },
        ...(latestDraft === undefined
          ? []
          : [
              {
                code: 'CONTINUE_DRAFT' as const,
                enabled: true,
                href: `/flight-plans/${latestDraft.id}`,
                label: 'Continue latest draft',
                reason: null,
              },
            ]),
      ],
      recentPlans: dashboardPlans,
    };
  }

  private async loadLatestAnalyses(planIds: readonly string[]): Promise<readonly FlightAnalysis[]> {
    if (planIds.length === 0) return [];
    const repository = this.dataSource.getRepository(FlightAnalysis);
    const latestIds = await repository
      .createQueryBuilder('analysis')
      .select('MAX(analysis.id)', 'id')
      .where('analysis.flight_plan_id IN (:...planIds)', { planIds })
      .groupBy('analysis.flight_plan_id')
      .getRawMany<IdRow>();
    const ids = latestIds.map((row) => row.id);
    return ids.length === 0 ? [] : repository.findBy({ id: In(ids) });
  }

  private toRecentPlan(
    plan: FlightPlan,
    analysis: FlightAnalysis | null,
    evaluation: AnalysisSafetyEvaluation | null,
    blockerCount: number,
    providers: readonly AnalysisProviderSnapshot[],
    now: Date,
  ): DashboardRecentPlan {
    return {
      action: getDashboardPlanAction(plan, analysis),
      analysis:
        analysis === null
          ? null
          : {
              blockerCount: Math.max(blockerCount, evaluation?.blockerCount ?? 0),
              failureCode: analysis.failureCode,
              id: analysis.id,
              progressPercent: analysis.progressPercent,
              safetyStatus: evaluation?.safetyStatus ?? null,
              status: analysis.status,
            },
      dataState: getDashboardPlanDataState(plan, analysis, providers, now),
      id: plan.id,
      name: plan.name,
      scheduledAt: plan.scheduledAt,
      selectedDrone: { displayName: plan.userDrone.displayName, id: plan.userDrone.id },
      status: plan.status,
      updatedAt: plan.updatedAt,
    };
  }
}
