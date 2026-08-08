import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { AnalysisEventBusService } from '@api/common/analysis-events/analysis-event-bus.service';
import type { PublishedAnalysisEvent } from '@api/common/analysis-events/analysis-event.contract';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { parseWithZodSchema } from '@api/common/http/zod-validation.pipe';
import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { BatteryStatus, UserDroneStatus } from '@api/modules/user-drones/entities/user-drone.enums';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';

import type {
  CreateFlightPlanDto,
  ListFlightPlansDto,
  MarkFlightPlanReadyDto,
  UpdateFlightPlanDto,
  WaypointInputDto,
} from './dto/flight-plan.dto';
import {
  replaceWaypointsExpectedRouteVersionSchema,
  replaceWaypointsSchema,
} from './dto/flight-plan.dto';
import type { FlightPlanId } from './dto/flight-plan-id.dto';
import {
  toFlightPlanListResponse,
  toFlightPlanResponse,
  type FlightPlanListResponse,
  type FlightPlanResponse,
} from './dto/flight-plan.response';
import type { RouteCalculationResponse } from './dto/route-calculation.response';
import { FlightPlan } from './entities/flight-plan.entity';
import { FlightPlanStatus } from './entities/flight-plan.enums';
import { Waypoint } from './entities/waypoint.entity';
import {
  BatteryDroneMismatchException,
  BatteryUnavailableException,
  FlightPlanArchivedException,
  FlightPlanReadyEligibilityException,
  FlightPlanNotFoundException,
  RouteIncompleteException,
  RouteVersionConflictException,
  UserDroneUnavailableException,
} from './flight-plan.exceptions';
import {
  assertWaypointSpeedsWithinDroneLimit,
  resolveDroneSpeedLimit,
} from './drone-speed-limit.service';
import { assertCompleteFlightPlanRoute } from './flight-plan-route-validation.service';
import { FlightPlanStateTransitionService } from './flight-plan-state-transition.service';
import { FlightPlanWaypointStore } from './flight-plan-waypoint.store';
import { FLIGHT_PLAN_RESERVE_PERCENT } from './flight-plan-reserve.constants';
import { RouteCalculationService } from './route-calculation.service';
import { ReadyEligibilityService } from './ready-eligibility.service';

type PlanDependencies = Readonly<{
  battery: Battery;
  userDrone: UserDrone;
}>;

function formatReservePercent(value: number): string {
  return value.toFixed(2);
}

function cloneName(name: string): string {
  const prefix = 'Copy of ';

  return `${prefix}${name.slice(0, 160 - prefix.length)}`;
}

function hasAnalysisInputUpdate(input: UpdateFlightPlanDto): boolean {
  return (
    input.userDroneId !== undefined ||
    input.batteryId !== undefined ||
    input.scheduledAt !== undefined ||
    input.reservePercent !== undefined
  );
}

@Injectable()
export class FlightPlansService {
  private readonly waypointStore = new FlightPlanWaypointStore();

  public constructor(
    private readonly dataSource: DataSource,
    private readonly routeCalculation: RouteCalculationService,
    private readonly transitions: FlightPlanStateTransitionService,
    private readonly analysisEvents: AnalysisEventBusService,
    private readonly readyEligibility: ReadyEligibilityService,
  ) {}

  public async create(
    principal: AuthenticatedPrincipal,
    input: CreateFlightPlanDto,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) => {
      const dependencies = await this.resolveDependencies(
        manager,
        principal.userId,
        input.userDroneId,
        input.batteryId,
        true,
      );
      const flightPlan = manager.getRepository(FlightPlan).create({
        ownerId: principal.userId,
        userDroneId: dependencies.userDrone.id,
        batteryId: dependencies.battery.id,
        sourceTemplateId: null,
        sourceTemplateVersionId: null,
        name: input.name,
        status: FlightPlanStatus.DRAFT,
        scheduledAt: new Date(input.scheduledAt),
        reservePercent: formatReservePercent(
          input.reservePercent ?? FLIGHT_PLAN_RESERVE_PERCENT.default,
        ),
        routeVersion: 0,
        archivedAt: null,
      });
      const saved = await manager.getRepository(FlightPlan).save(flightPlan);

      return this.toResponse(manager, saved);
    });
  }

  public async list(
    principal: AuthenticatedPrincipal,
    filter: ListFlightPlansDto,
  ): Promise<
    Readonly<{
      items: readonly FlightPlanListResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
    const query = this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .leftJoinAndSelect('flightPlan.userDrone', 'userDrone')
      .leftJoinAndSelect('flightPlan.battery', 'battery')
      .where('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('flightPlan.archived_at IS NULL');

    if (filter.status !== undefined) {
      query.andWhere('flightPlan.status = :status', { status: filter.status });
    }

    if (filter.search !== undefined) {
      query.andWhere('LOWER(flightPlan.name) LIKE LOWER(:search)', {
        search: `%${filter.search}%`,
      });
    }

    const total = await query.clone().getCount();
    const flightPlans = await query
      .orderBy('flightPlan.scheduled_at', 'ASC')
      .addOrderBy('flightPlan.id', 'ASC')
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getMany();
    const routeCompleteness = await this.routeCompletenessByPlan(
      flightPlans.map((flightPlan) => flightPlan.id),
    );

    return {
      items: flightPlans.map((flightPlan) =>
        toFlightPlanListResponse(flightPlan, routeCompleteness.get(flightPlan.id) ?? false),
      ),
      page: filter.page,
      pageSize: filter.pageSize,
      total,
      totalPages: Math.ceil(total / filter.pageSize),
    };
  }

  public async getById(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.toResponse(
      this.dataSource.manager,
      await this.loadOwnedPlan(this.dataSource.manager, id, principal.userId, false, false),
    );
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
    input: UpdateFlightPlanDto,
  ): Promise<FlightPlanResponse> {
    const response = await this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedPlan(manager, id, principal.userId, true, true);
      const changesAnalysisInput = hasAnalysisInputUpdate(input);

      if (changesAnalysisInput && input.expectedRouteVersion !== flightPlan.routeVersion) {
        throw new RouteVersionConflictException();
      }

      if (input.name !== undefined) {
        flightPlan.name = input.name;
      }

      if (changesAnalysisInput) {
        const targetUserDroneId = input.userDroneId ?? flightPlan.userDroneId;
        const targetBatteryId = input.batteryId ?? flightPlan.batteryId;
        const dependencies = await this.resolveDependencies(
          manager,
          principal.userId,
          targetUserDroneId,
          targetBatteryId,
          true,
        );
        const targetScheduledAt =
          input.scheduledAt === undefined ? flightPlan.scheduledAt : new Date(input.scheduledAt);
        const targetReservePercent =
          input.reservePercent === undefined
            ? flightPlan.reservePercent
            : formatReservePercent(input.reservePercent);
        const inputChanged =
          dependencies.userDrone.id !== flightPlan.userDroneId ||
          dependencies.battery.id !== flightPlan.batteryId ||
          targetScheduledAt.getTime() !== flightPlan.scheduledAt.getTime() ||
          targetReservePercent !== flightPlan.reservePercent;

        if (dependencies.userDrone.id !== flightPlan.userDroneId) {
          assertWaypointSpeedsWithinDroneLimit(
            dependencies.userDrone,
            await this.waypointStore.listSpeeds(manager, flightPlan.id),
          );
        }

        flightPlan.userDroneId = dependencies.userDrone.id;
        flightPlan.batteryId = dependencies.battery.id;
        flightPlan.scheduledAt = targetScheduledAt;
        flightPlan.reservePercent = targetReservePercent;

        if (inputChanged) {
          flightPlan.status = this.transitions.resetAfterAnalysisInputChange(flightPlan.status);
          flightPlan.routeVersion += 1;
          this.clearReadyProvenance(flightPlan);
        }
      }

      const saved = await manager.getRepository(FlightPlan).save(flightPlan);

      return this.toResponse(manager, saved);
    });
    await this.publishOutdatedAnalyses(response.id);
    return response;
  }

  public async archive(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedPlan(manager, id, principal.userId, true, true);
      this.transitions.assertCanArchive(flightPlan.status);
      flightPlan.archivedAt = new Date();

      return this.toResponse(manager, await manager.getRepository(FlightPlan).save(flightPlan));
    });
  }

  public async clone(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) => {
      const source = await this.loadOwnedPlan(manager, id, principal.userId, false, true);
      const dependencies = await this.resolveDependencies(
        manager,
        principal.userId,
        source.userDroneId,
        source.batteryId,
        true,
      );
      const clone = await manager.getRepository(FlightPlan).save(
        manager.getRepository(FlightPlan).create({
          ownerId: principal.userId,
          userDroneId: dependencies.userDrone.id,
          batteryId: dependencies.battery.id,
          sourceTemplateId: null,
          sourceTemplateVersionId: null,
          name: cloneName(source.name),
          status: FlightPlanStatus.DRAFT,
          scheduledAt: source.scheduledAt,
          reservePercent: source.reservePercent,
          routeVersion: 0,
          archivedAt: null,
        }),
      );
      await this.waypointStore.clone(manager, source.id, clone.id);

      return this.toResponse(manager, clone);
    });
  }

  public async getTemplateSourceSnapshot(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) =>
      this.toResponse(manager, await this.loadOwnedPlan(manager, id, principal.userId, true, true)),
    );
  }

  public async createFromTemplate(
    principal: AuthenticatedPrincipal,
    sourceTemplateId: string,
    sourceTemplateVersionId: string,
    input: CreateFlightPlanDto,
    waypoints: readonly WaypointInputDto[],
    entityManager?: EntityManager,
  ): Promise<FlightPlanResponse> {
    const create = async (manager: EntityManager): Promise<FlightPlanResponse> => {
      assertCompleteFlightPlanRoute(waypoints);
      const dependencies = await this.resolveDependencies(
        manager,
        principal.userId,
        input.userDroneId,
        input.batteryId,
        true,
      );
      assertWaypointSpeedsWithinDroneLimit(dependencies.userDrone, waypoints);
      const flightPlan = await manager.getRepository(FlightPlan).save(
        manager.getRepository(FlightPlan).create({
          ownerId: principal.userId,
          userDroneId: dependencies.userDrone.id,
          batteryId: dependencies.battery.id,
          sourceTemplateId,
          sourceTemplateVersionId,
          name: input.name,
          status: FlightPlanStatus.DRAFT,
          scheduledAt: new Date(input.scheduledAt),
          reservePercent: formatReservePercent(
            input.reservePercent ?? FLIGHT_PLAN_RESERVE_PERCENT.default,
          ),
          routeVersion: 1,
          archivedAt: null,
        }),
      );
      await this.waypointStore.replace(manager, flightPlan.id, waypoints);
      return this.toResponse(manager, flightPlan);
    };
    return entityManager === undefined
      ? this.dataSource.transaction(create)
      : create(entityManager);
  }

  public async replaceWaypoints(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
    input: unknown,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedPlan(manager, id, principal.userId, true, true);
      const expectedRouteVersion = replaceWaypointsExpectedRouteVersionSchema.safeParse(input);

      if (
        expectedRouteVersion.success &&
        expectedRouteVersion.data.expectedRouteVersion !== flightPlan.routeVersion
      ) {
        throw new RouteVersionConflictException();
      }

      const route = parseWithZodSchema(replaceWaypointsSchema, input);
      assertCompleteFlightPlanRoute(route.waypoints);
      assertWaypointSpeedsWithinDroneLimit(
        await this.loadActivePlanDrone(manager, flightPlan.userDroneId),
        route.waypoints,
      );
      const nextStatus = this.transitions.resetAfterAnalysisInputChange(flightPlan.status);
      flightPlan.status = nextStatus;
      flightPlan.routeVersion += 1;
      this.clearReadyProvenance(flightPlan);
      const saved = await manager.getRepository(FlightPlan).save(flightPlan);
      await this.waypointStore.replace(manager, flightPlan.id, route.waypoints);

      return this.toResponse(manager, saved);
    });
  }

  public async getRouteCalculation(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
  ): Promise<RouteCalculationResponse> {
    return this.dataSource.transaction(async (manager) => {
      // Route replacement locks the same plan row, so this is a committed, version-consistent snapshot.
      const flightPlan = await this.loadOwnedPlan(manager, id, principal.userId, true, true);
      if (flightPlan.routeGeometry === null) {
        throw new RouteIncompleteException();
      }

      const speedLimit = resolveDroneSpeedLimit(
        await this.loadActivePlanDrone(manager, flightPlan.userDroneId),
      );

      return this.routeCalculation.calculate({
        maximumSpeedMps: speedLimit.maximumSpeedMps,
        routeVersion: flightPlan.routeVersion,
        waypoints: await this.waypointStore.list(manager, flightPlan.id),
      });
    });
  }

  public async markReady(
    principal: AuthenticatedPrincipal,
    id: FlightPlanId,
    input: MarkFlightPlanReadyDto,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedPlan(manager, id, principal.userId, true, true);
      if (input.expectedRouteVersion !== flightPlan.routeVersion) {
        throw new RouteVersionConflictException();
      }

      if (
        flightPlan.status === FlightPlanStatus.READY &&
        flightPlan.readyAnalysisId === input.analysisId &&
        flightPlan.readyRouteVersion === flightPlan.routeVersion &&
        (input.expectedInputHash === undefined ||
          flightPlan.readyInputHash === input.expectedInputHash)
      ) {
        return this.toResponse(manager, flightPlan);
      }

      if (flightPlan.status !== FlightPlanStatus.ANALYZED) {
        throw new FlightPlanReadyEligibilityException(
          'ANALYSIS_NOT_READY_CANDIDATE',
          'A current completed analysis is required before marking this plan ready.',
        );
      }

      const eligibility = await this.readyEligibility.evaluate(
        manager,
        flightPlan,
        input.analysisId,
        input.expectedInputHash,
      );
      if (
        !eligibility.eligible ||
        eligibility.analysis === null ||
        eligibility.evaluation === null
      ) {
        throw this.toReadyEligibilityException(eligibility.reasons);
      }

      flightPlan.status = this.transitions.transition(flightPlan.status, FlightPlanStatus.READY, {
        hasBlockingFindings: false,
        requiredDataCurrent: true,
      });
      flightPlan.readyAnalysisId = eligibility.analysis.id;
      flightPlan.readySafetyEvaluationId = eligibility.evaluation.id;
      flightPlan.readyAt = new Date();
      flightPlan.readyRouteVersion = flightPlan.routeVersion;
      flightPlan.readyInputHash = eligibility.analysis.inputHash;
      flightPlan.readyRuleSetVersion = eligibility.evaluation.ruleSetVersion;
      flightPlan.readySafetyStatus = eligibility.evaluation.safetyStatus;

      return this.toResponse(manager, await manager.getRepository(FlightPlan).save(flightPlan));
    });
  }

  private async toResponse(
    manager: EntityManager,
    flightPlan: FlightPlan,
  ): Promise<FlightPlanResponse> {
    const planWithDependencies = await manager
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .leftJoinAndSelect('flightPlan.userDrone', 'userDrone')
      .leftJoinAndSelect('flightPlan.battery', 'battery')
      .where('flightPlan.id = :id', { id: flightPlan.id })
      .getOneOrFail();

    return toFlightPlanResponse(
      planWithDependencies,
      await this.waypointStore.list(manager, flightPlan.id),
    );
  }

  private clearReadyProvenance(flightPlan: FlightPlan): void {
    flightPlan.readyAnalysisId = null;
    flightPlan.readySafetyEvaluationId = null;
    flightPlan.readyAt = null;
    flightPlan.readyRouteVersion = null;
    flightPlan.readyInputHash = null;
    flightPlan.readyRuleSetVersion = null;
    flightPlan.readySafetyStatus = null;
  }

  private toReadyEligibilityException(
    reasons: readonly string[],
  ): FlightPlanReadyEligibilityException {
    if (
      reasons.includes('BLOCKING_FINDINGS_PRESENT') ||
      reasons.includes('UNRESOLVED_RULE_RESULTS')
    ) {
      return new FlightPlanReadyEligibilityException(
        'ANALYSIS_HAS_BLOCKERS',
        'Resolve blocking safety findings before marking this plan ready.',
      );
    }
    if (reasons.includes('ANALYSIS_NOT_LATEST')) {
      return new FlightPlanReadyEligibilityException(
        'ANALYSIS_NOT_LATEST',
        'Use the latest current analysis before marking this plan ready.',
      );
    }
    if (reasons.includes('ANALYSIS_RULE_VERSION_INVALID')) {
      return new FlightPlanReadyEligibilityException(
        'ANALYSIS_RULE_VERSION_INVALID',
        'The analysis rule version is not valid for this transition.',
      );
    }
    if (
      reasons.includes('SAFETY_CONFIDENCE_TOO_LOW') ||
      reasons.includes('BATTERY_CONFIDENCE_TOO_LOW')
    ) {
      return new FlightPlanReadyEligibilityException(
        'ANALYSIS_CONFIDENCE_TOO_LOW',
        'Analysis confidence is too low to mark this plan ready.',
      );
    }
    if (
      reasons.includes('PROVIDER_DATA_EXPIRED') ||
      reasons.includes('PROVIDER_DATA_STALE') ||
      reasons.includes('PROVIDER_DATA_MISSING') ||
      reasons.includes('PROVIDER_COVERAGE_INCOMPLETE')
    ) {
      return new FlightPlanReadyEligibilityException(
        'ANALYSIS_PROVIDER_DATA_INCOMPLETE',
        'Current provider data is required before marking this plan ready.',
      );
    }
    return new FlightPlanReadyEligibilityException(
      'ANALYSIS_NOT_READY_CANDIDATE',
      'This analysis is not currently eligible to mark the plan ready.',
    );
  }

  private isRouteComplete(
    waypoints: readonly Readonly<{ order: number; type: string }>[],
  ): boolean {
    return (
      waypoints.filter((waypoint) => waypoint.type === 'HOME' && waypoint.order === 0).length ===
        1 && waypoints.some((waypoint) => waypoint.type === 'WAYPOINT')
    );
  }

  private async routeCompletenessByPlan(
    planIds: readonly string[],
  ): Promise<ReadonlyMap<string, boolean>> {
    if (planIds.length === 0) return new Map();
    const rows = await this.dataSource
      .getRepository(Waypoint)
      .createQueryBuilder('waypoint')
      .select('waypoint.flight_plan_id', 'flightPlanId')
      .addSelect("SUM(waypoint.type = 'HOME' AND waypoint.`order` = 0)", 'homeCount')
      .addSelect("SUM(waypoint.type = 'WAYPOINT')", 'waypointCount')
      .where('waypoint.flight_plan_id IN (:...planIds)', { planIds })
      .groupBy('waypoint.flight_plan_id')
      .getRawMany<Readonly<{ flightPlanId: string; homeCount: string; waypointCount: string }>>();

    return new Map(
      rows.map((row) => [
        String(row.flightPlanId),
        Number(row.homeCount) === 1 && Number(row.waypointCount) > 0,
      ]),
    );
  }

  private async loadOwnedPlan(
    manager: EntityManager,
    id: string,
    ownerId: string,
    activeOnly: boolean,
    lock: boolean,
  ): Promise<FlightPlan> {
    const query = manager
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .where('flightPlan.id = :id', { id })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId });

    if (lock) {
      query.setLock('pessimistic_write');
    }

    const flightPlan = await query.getOne();

    if (flightPlan === null) {
      throw new FlightPlanNotFoundException();
    }

    if (activeOnly && flightPlan.archivedAt !== null) {
      throw new FlightPlanArchivedException();
    }

    return flightPlan;
  }

  private async resolveDependencies(
    manager: EntityManager,
    ownerId: string,
    userDroneId: string,
    batteryId: string,
    lock: boolean,
  ): Promise<PlanDependencies> {
    const droneQuery = manager
      .getRepository(UserDrone)
      .createQueryBuilder('drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.id = :id', { id: userDroneId })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL');

    if (lock) {
      droneQuery.setLock('pessimistic_write');
    }

    const userDrone = await droneQuery.getOne();

    if (userDrone === null) {
      throw new UserDroneUnavailableException();
    }

    const batteryQuery = manager
      .getRepository(Battery)
      .createQueryBuilder('battery')
      .innerJoinAndSelect('battery.userDrone', 'drone')
      .where('battery.id = :id', { id: batteryId })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .andWhere('drone.status = :droneStatus', { droneStatus: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL')
      .andWhere('battery.status = :batteryStatus', { batteryStatus: BatteryStatus.ACTIVE })
      .andWhere('battery.archived_at IS NULL');

    if (lock) {
      batteryQuery.setLock('pessimistic_write');
    }

    const battery = await batteryQuery.getOne();

    if (battery === null) {
      throw new BatteryUnavailableException();
    }

    if (battery.userDroneId !== userDrone.id) {
      throw new BatteryDroneMismatchException();
    }

    return { userDrone, battery };
  }

  private async loadActivePlanDrone(manager: EntityManager, id: string): Promise<UserDrone> {
    const drone = await manager
      .getRepository(UserDrone)
      .createQueryBuilder('drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.id = :id', { id })
      .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL')
      .getOne();

    if (drone === null) {
      throw new UserDroneUnavailableException();
    }

    return drone;
  }

  private async publishOutdatedAnalyses(flightPlanId: string): Promise<void> {
    const analyses = await this.dataSource
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.flight_plan_id = :flightPlanId', { flightPlanId })
      .andWhere('analysis.route_version <> flightPlan.route_version')
      .getMany();
    await Promise.all(
      analyses.map(async (analysis) => {
        const event: PublishedAnalysisEvent = {
          type: 'analysis.outdated',
          payload: {
            analysisId: analysis.id,
            completedAt: analysis.completedAt?.toISOString() ?? null,
            createdAt: analysis.createdAt.toISOString(),
            failure:
              analysis.failureCode === null || analysis.failureMessage === null
                ? null
                : {
                    code: analysis.failureCode,
                    message: analysis.failureMessage,
                    retryable: analysis.failureRetryable === true,
                    stage: analysis.failedStage ?? analysis.progressStage,
                  },
            flightPlanId: analysis.flightPlanId,
            inputHashPrefix: analysis.inputHash.slice(0, 12),
            lifecycleVersion: analysis.lifecycleVersion,
            outdated: true,
            progressPercent: analysis.progressPercent,
            progressStage: analysis.progressStage,
            routeVersion: analysis.routeVersion,
            status: analysis.status,
            updatedAt: analysis.updatedAt.toISOString(),
          },
        };
        await this.analysisEvents.publish(event);
      }),
    );
  }
}
