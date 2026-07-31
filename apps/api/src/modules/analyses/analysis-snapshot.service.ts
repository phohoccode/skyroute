import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { ANALYSIS_JOB_CONTRACT_VERSION } from '@api/config/analysis-queue.config';
import {
  ANALYSIS_CONFIG_VERSION,
  ANALYSIS_SNAPSHOT_VERSION,
  type AnalysisDroneSnapshot,
  type AnalysisInputSnapshot,
  type AnalysisRouteWaypointSnapshot,
} from '@api/modules/analyses/analysis-snapshot.contract';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import {
  AnalysisSegmentType,
  AnalysisProgressStage,
  FlightAnalysisStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import type { RouteCalculationResponse } from '@api/modules/flight-plans/dto/route-calculation.response';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import {
  FlightPlanStatus,
  WaypointType,
} from '@api/modules/flight-plans/entities/flight-plan.enums';
import {
  FlightPlanArchivedException,
  FlightPlanNotFoundException,
  RouteIncompleteException,
} from '@api/modules/flight-plans/flight-plan.exceptions';
import { FlightPlanWaypointStore } from '@api/modules/flight-plans/flight-plan-waypoint.store';
import { resolveDroneSpeedLimit } from '@api/modules/flight-plans/drone-speed-limit.service';
import { RouteCalculationService } from '@api/modules/flight-plans/route-calculation.service';
import { FlightPlanStateTransitionService } from '@api/modules/flight-plans/flight-plan-state-transition.service';
import { getBatteryEffectiveSpecifications } from '@api/modules/user-drones/battery-effective-specifications';
import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { BatteryStatus, UserDroneStatus } from '@api/modules/user-drones/entities/user-drone.enums';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import {
  SafetyRuleResolutionError,
  SafetyRuleResolver,
} from '@api/modules/safety-rules/safety-rule-resolver.service';

import {
  AnalysisBatteryUnavailableException,
  AnalysisCalculationUnavailableException,
  AnalysisDroneUnavailableException,
  AnalysisInputIncompleteException,
  AnalysisRouteVersionChangedException,
  AnalysisInputOutdatedException,
  AnalysisRetryInputOutdatedException,
  AnalysisRetryNotAllowedException,
  SafetyRuleSnapshotHashMismatchException,
  SafetyRuleSnapshotMissingException,
  AnalysisSnapshotInvalidException,
  AnalysisStateConflictException,
} from './analysis.exceptions';
import {
  createAnalysisIdempotencyKey,
  createAnalysisJobId,
  createAnalysisRetryIdempotencyKey,
} from './analysis-job.contract';
import { sha256CanonicalJson } from './canonical-json';

type AnalysisDependencies = Readonly<{
  battery: Battery;
  drone: UserDrone;
}>;

export type PreparedAnalysisSubmission = Readonly<{
  analysis: FlightAnalysis;
  created: boolean;
}>;

export type PreparedAnalysisRetry = PreparedAnalysisSubmission;

function asFiniteNumber(value: number | string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) throw new AnalysisSnapshotInvalidException();

  return Object.is(parsed, -0) ? 0 : parsed;
}

function formatDecimal(value: number, scale: number): string {
  if (!Number.isFinite(value)) throw new AnalysisSnapshotInvalidException();

  return value.toFixed(scale);
}

function normalizeSnapshotValue(value: unknown): unknown {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new AnalysisSnapshotInvalidException();
    if (Number.isInteger(value)) return value;

    const normalized = Number(value.toFixed(9));
    return Object.is(normalized, -0) ? 0 : normalized;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(normalizeSnapshotValue);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Readonly<Record<string, unknown>>).map(([key, item]) => [
        key,
        normalizeSnapshotValue(item),
      ]),
    );
  }

  throw new AnalysisSnapshotInvalidException();
}

function normalizeAnalysisSnapshot(snapshot: AnalysisInputSnapshot): AnalysisInputSnapshot {
  return normalizeSnapshotValue(snapshot) as AnalysisInputSnapshot;
}

export function immutableRetryRuleConfig(
  analysis: Pick<
    FlightAnalysis,
    'inputSnapshot' | 'ruleVersion' | 'safetyRuleSetHash' | 'safetyRuleSetId'
  >,
): AnalysisInputSnapshot['analysisConfig'] {
  const ruleConfig = analysis.inputSnapshot.analysisConfig;
  const ruleSetId = ruleConfig.ruleSetId;
  const ruleSetHash = ruleConfig.ruleSetHash;
  if (
    analysis.safetyRuleSetId === null ||
    analysis.safetyRuleSetHash === null ||
    ruleSetId === undefined ||
    ruleSetHash === undefined ||
    ruleSetId.length === 0 ||
    ruleSetHash.length === 0
  ) {
    throw new SafetyRuleSnapshotMissingException();
  }
  if (
    ruleSetId !== analysis.safetyRuleSetId ||
    ruleSetHash !== analysis.safetyRuleSetHash ||
    ruleConfig.ruleVersion !== analysis.ruleVersion
  ) {
    throw new SafetyRuleSnapshotHashMismatchException();
  }
  return ruleConfig;
}

function snapshotWaypoints(
  waypoints: readonly Readonly<{
    altitudeMeters: string;
    hoverSeconds: string;
    latitude: number;
    longitude: number;
    order: number;
    speedMps: string;
    type: WaypointType;
  }>[],
): readonly AnalysisRouteWaypointSnapshot[] {
  return waypoints
    .map((waypoint) => ({
      altitudeMeters: asFiniteNumber(waypoint.altitudeMeters),
      hoverSeconds: asFiniteNumber(waypoint.hoverSeconds),
      latitude: asFiniteNumber(waypoint.latitude),
      longitude: asFiniteNumber(waypoint.longitude),
      order: waypoint.order,
      speedMps: asFiniteNumber(waypoint.speedMps),
      type: waypoint.type,
    }))
    .toSorted((left, right) => left.order - right.order);
}

function snapshotDrone(drone: UserDrone): AnalysisDroneSnapshot {
  const speedLimit = resolveDroneSpeedLimit(drone);

  if (drone.isCustomConfiguration) {
    const specs = drone.customSpecs;
    if (specs === null) throw new AnalysisSnapshotInvalidException();

    return {
      customSpecs: {
        cruiseSpeedMps: asFiniteNumber(specs.cruiseSpeedMps),
        maxSpeedMps: asFiniteNumber(specs.maxSpeedMps),
        maxWindSpeedMps: asFiniteNumber(specs.maxWindSpeedMps),
        nominalFlightMinutes: asFiniteNumber(specs.nominalFlightMinutes),
        weightKg: asFiniteNumber(specs.weightKg),
      },
      displayName: drone.displayName,
      droneModel: null,
      effectiveSpecifications: {
        cruiseSpeedMps: asFiniteNumber(specs.cruiseSpeedMps),
        maxSpeedMps: speedLimit.maximumSpeedMps,
        maxWindSpeedMps: asFiniteNumber(specs.maxWindSpeedMps),
        nominalFlightMinutes: asFiniteNumber(specs.nominalFlightMinutes),
        source: speedLimit.source,
        weightKg: asFiniteNumber(specs.weightKg),
      },
      id: drone.id,
      source: speedLimit.source,
    };
  }

  const model = drone.droneModel;
  if (model === null || model.status !== DroneModelStatus.ACTIVE || model.archivedAt !== null) {
    throw new AnalysisSnapshotInvalidException();
  }

  return {
    customSpecs: null,
    displayName: drone.displayName,
    droneModel: {
      id: model.id,
      manufacturer: model.manufacturer,
      modelName: model.modelName,
      version: model.version,
    },
    effectiveSpecifications: {
      cruiseSpeedMps: asFiniteNumber(model.cruiseSpeedMps),
      maxSpeedMps: speedLimit.maximumSpeedMps,
      maxWindSpeedMps: asFiniteNumber(model.maxWindSpeedMps),
      nominalFlightMinutes: asFiniteNumber(model.nominalFlightMinutes),
      source: speedLimit.source,
      weightKg: asFiniteNumber(model.weightKg),
    },
    id: drone.id,
    source: speedLimit.source,
  };
}

@Injectable()
export class AnalysisSnapshotService {
  private readonly waypointStore = new FlightPlanWaypointStore();

  public constructor(
    private readonly dataSource: DataSource,
    private readonly routeCalculation: RouteCalculationService,
    private readonly transitions: FlightPlanStateTransitionService,
    private readonly safetyRules: SafetyRuleResolver,
  ) {}

  /** Builds a snapshot under the same locks used to protect route and dependency updates. */
  public async buildForFlightPlan(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
  ): Promise<Readonly<{ inputHash: string; snapshot: AnalysisInputSnapshot }>> {
    return this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedActivePlan(manager, principal.userId, flightPlanId);
      const snapshot = await this.buildSnapshot(manager, principal.userId, flightPlan);

      return { inputHash: sha256CanonicalJson(snapshot), snapshot };
    });
  }

  public async createFoundationAnalysis(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
  ): Promise<FlightAnalysis> {
    return this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedActivePlan(manager, principal.userId, flightPlanId);
      const snapshot = await this.buildSnapshot(manager, principal.userId, flightPlan);
      const idempotencyKey = createAnalysisIdempotencyKey({
        flightPlanId: flightPlan.id,
        inputHash: sha256CanonicalJson(snapshot),
        ownerId: principal.userId,
        ruleVersion: snapshot.analysisConfig.ruleVersion,
      });
      const existing = await manager.getRepository(FlightAnalysis).findOne({
        where: { idempotencyKey },
      });
      if (existing !== null) return existing;

      return this.persistAnalysis(manager, principal.userId, flightPlan, snapshot);
    });
  }

  public async prepareSubmission(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
    expectedRouteVersion: number | undefined,
  ): Promise<PreparedAnalysisSubmission> {
    return this.dataSource.transaction(async (manager) => {
      const flightPlan = await this.loadOwnedActivePlan(manager, principal.userId, flightPlanId);
      if (expectedRouteVersion !== undefined && expectedRouteVersion !== flightPlan.routeVersion) {
        throw new AnalysisInputOutdatedException();
      }

      const snapshot = await this.buildSnapshot(manager, principal.userId, flightPlan);
      const inputHash = sha256CanonicalJson(snapshot);
      const idempotencyKey = createAnalysisIdempotencyKey({
        flightPlanId: flightPlan.id,
        inputHash,
        ownerId: principal.userId,
        ruleVersion: snapshot.analysisConfig.ruleVersion,
      });
      const existing = await manager.getRepository(FlightAnalysis).findOne({
        where: { idempotencyKey },
      });
      if (existing !== null) return { analysis: existing, created: false };

      if (flightPlan.status !== FlightPlanStatus.DRAFT) {
        throw new AnalysisStateConflictException();
      }

      const analysis = await this.persistAnalysis(manager, principal.userId, flightPlan, snapshot);
      flightPlan.status = this.transitions.transition(
        flightPlan.status,
        FlightPlanStatus.ANALYZING,
        { analysisRequested: true },
      );
      await manager.getRepository(FlightPlan).save(flightPlan);

      return { analysis, created: true };
    });
  }

  public async prepareRetry(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<PreparedAnalysisRetry> {
    return this.dataSource.transaction(async (manager) => {
      const failed = await manager
        .getRepository(FlightAnalysis)
        .createQueryBuilder('analysis')
        .innerJoin('analysis.flightPlan', 'flightPlan')
        .where('analysis.id = :analysisId', { analysisId })
        .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
        .setLock('pessimistic_write')
        .getOne();
      if (failed === null) throw new FlightPlanNotFoundException();
      if (
        failed.status !== FlightAnalysisStatus.FAILED ||
        (failed.failureCode !== 'ANALYSIS_ENQUEUE_FAILED' &&
          failed.failureCode !== 'ANALYSIS_PROCESSING_FAILED')
      ) {
        throw new AnalysisRetryNotAllowedException();
      }
      const flightPlan = await this.loadOwnedActivePlan(
        manager,
        principal.userId,
        failed.flightPlanId,
      );
      const ruleConfig = await this.retryRuleConfig(manager, failed);
      const snapshot = await this.buildSnapshot(manager, principal.userId, flightPlan, ruleConfig);
      const inputHash = sha256CanonicalJson(snapshot);
      if (
        flightPlan.routeVersion !== failed.routeVersion ||
        inputHash !== failed.inputHash ||
        snapshot.analysisConfig.ruleVersion !== failed.ruleVersion
      ) {
        throw new AnalysisRetryInputOutdatedException();
      }
      const existing = await manager.getRepository(FlightAnalysis).findOne({
        where: {
          retryOfAnalysisId: failed.id,
          attemptNumber: failed.attemptNumber + 1,
        },
      });
      if (existing !== null) return { analysis: existing, created: false };
      if (
        flightPlan.status !== FlightPlanStatus.ANALYSIS_FAILED &&
        flightPlan.status !== FlightPlanStatus.DRAFT
      ) {
        throw new AnalysisStateConflictException();
      }
      const analysis = await this.persistAnalysis(manager, principal.userId, flightPlan, snapshot, {
        attemptNumber: failed.attemptNumber + 1,
        idempotencyKey: createAnalysisRetryIdempotencyKey({
          attemptNumber: failed.attemptNumber + 1,
          retryOfAnalysisId: failed.id,
        }),
        retryOfAnalysisId: failed.id,
      });
      if (flightPlan.status === FlightPlanStatus.ANALYSIS_FAILED) {
        flightPlan.status = this.transitions.transition(flightPlan.status, FlightPlanStatus.DRAFT);
      }
      flightPlan.status = this.transitions.transition(
        flightPlan.status,
        FlightPlanStatus.ANALYZING,
        {
          analysisRequested: true,
        },
      );
      await manager.getRepository(FlightPlan).save(flightPlan);
      return { analysis, created: true };
    });
  }

  /** Refreshes weather by creating a new immutable attempt; the prior result is never mutated. */
  public async prepareWeatherRefresh(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<PreparedAnalysisRetry> {
    return this.dataSource.transaction(async (manager) => {
      const completed = await manager
        .getRepository(FlightAnalysis)
        .createQueryBuilder('analysis')
        .innerJoin('analysis.flightPlan', 'flightPlan')
        .where('analysis.id = :analysisId', { analysisId })
        .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
        .setLock('pessimistic_write')
        .getOne();
      if (completed === null) throw new FlightPlanNotFoundException();
      if (completed.status !== FlightAnalysisStatus.COMPLETED) {
        throw new AnalysisRetryNotAllowedException();
      }
      const flightPlan = await this.loadOwnedActivePlan(
        manager,
        principal.userId,
        completed.flightPlanId,
      );
      const ruleConfig = await this.retryRuleConfig(manager, completed);
      const snapshot = await this.buildSnapshot(manager, principal.userId, flightPlan, ruleConfig);
      const inputHash = sha256CanonicalJson(snapshot);
      if (
        flightPlan.routeVersion !== completed.routeVersion ||
        inputHash !== completed.inputHash ||
        snapshot.analysisConfig.ruleVersion !== completed.ruleVersion
      ) {
        throw new AnalysisRetryInputOutdatedException();
      }
      const existing = await manager.getRepository(FlightAnalysis).findOne({
        where: {
          retryOfAnalysisId: completed.id,
          attemptNumber: completed.attemptNumber + 1,
        },
      });
      if (existing !== null) return { analysis: existing, created: false };
      if (
        flightPlan.status !== FlightPlanStatus.ANALYZED &&
        flightPlan.status !== FlightPlanStatus.READY
      ) {
        throw new AnalysisStateConflictException();
      }
      const analysis = await this.persistAnalysis(manager, principal.userId, flightPlan, snapshot, {
        attemptNumber: completed.attemptNumber + 1,
        idempotencyKey: createAnalysisRetryIdempotencyKey({
          attemptNumber: completed.attemptNumber + 1,
          retryOfAnalysisId: completed.id,
        }),
        retryOfAnalysisId: completed.id,
      });
      flightPlan.status = this.transitions.transition(flightPlan.status, FlightPlanStatus.DRAFT);
      flightPlan.status = this.transitions.transition(
        flightPlan.status,
        FlightPlanStatus.ANALYZING,
        {
          analysisRequested: true,
        },
      );
      await manager.getRepository(FlightPlan).save(flightPlan);
      return { analysis, created: true };
    });
  }

  private async persistAnalysis(
    manager: EntityManager,
    ownerId: string,
    flightPlan: FlightPlan,
    snapshot: AnalysisInputSnapshot,
    retry: Readonly<{
      attemptNumber: number;
      idempotencyKey: string;
      retryOfAnalysisId: string | null;
    }> = {
      attemptNumber: 1,
      idempotencyKey: createAnalysisIdempotencyKey({
        flightPlanId: flightPlan.id,
        inputHash: sha256CanonicalJson(snapshot),
        ownerId,
        ruleVersion: snapshot.analysisConfig.ruleVersion,
      }),
      retryOfAnalysisId: null,
    },
  ): Promise<FlightAnalysis> {
    const inputHash = sha256CanonicalJson(snapshot);
    const now = new Date();
    const analysisRepository = manager.getRepository(FlightAnalysis);
    const analysis = await analysisRepository.save(
      analysisRepository.create({
        attemptNumber: retry.attemptNumber,
        attemptCount: 0,
        completedAt: null,
        executionCapabilities: null,
        failedAt: null,
        failureCode: null,
        failureMessage: null,
        flightPlanId: flightPlan.id,
        idempotencyKey: retry.idempotencyKey,
        inputHash,
        inputSnapshot: snapshot,
        jobContractVersion: ANALYSIS_JOB_CONTRACT_VERSION,
        jobId: null,
        lifecycleVersion: 0,
        progressPercent: 0,
        progressStage: AnalysisProgressStage.QUEUED,
        queuedAt: now,
        routeCalculationVersion: snapshot.calculation.calculationVersion,
        routeVersion: snapshot.route.routeVersion,
        retryOfAnalysisId: retry.retryOfAnalysisId,
        ruleVersion: snapshot.analysisConfig.ruleVersion,
        safetyRuleResolvedAt: now,
        safetyRuleSetHash: snapshot.analysisConfig.ruleSetHash,
        safetyRuleSetId: snapshot.analysisConfig.ruleSetId,
        startedAt: null,
        status: FlightAnalysisStatus.QUEUED,
      }),
    );
    analysis.jobId = createAnalysisJobId(analysis.id, analysis.inputHash);
    await analysisRepository.save(analysis);
    const segments = snapshot.calculation.segments.map((segment) =>
      manager.getRepository(AnalysisSegment).create({
        cumulativeDistanceMeters: formatDecimal(segment.cumulativeDistanceMeters, 3),
        cumulativeElapsedSeconds: formatDecimal(segment.cumulativeElapsedSeconds, 3),
        distanceMeters: formatDecimal(segment.distanceMeters, 3),
        flightAnalysisId: analysis.id,
        fromAltitudeMeters: formatDecimal(segment.from.altitudeMeters, 3),
        fromLatitude: formatDecimal(segment.from.latitude, 7),
        fromLongitude: formatDecimal(segment.from.longitude, 7),
        fromWaypointOrder: segment.from.order,
        fromWaypointType: segment.from.type,
        segmentIndex: segment.index,
        speedMps: formatDecimal(segment.speedMps, 3),
        speedSource: segment.speedSource,
        toAltitudeMeters: formatDecimal(segment.to.altitudeMeters, 3),
        toLatitude: formatDecimal(segment.to.latitude, 7),
        toLongitude: formatDecimal(segment.to.longitude, 7),
        toWaypointOrder: segment.to.order,
        toWaypointType: segment.to.type,
        travelSeconds: formatDecimal(segment.travelSeconds, 3),
        type:
          segment.type === 'OUTBOUND'
            ? AnalysisSegmentType.OUTBOUND
            : AnalysisSegmentType.RETURN_HOME,
      }),
    );

    await manager.getRepository(AnalysisSegment).save(segments);

    return analysis;
  }

  private async buildSnapshot(
    manager: EntityManager,
    ownerId: string,
    flightPlan: FlightPlan,
    ruleConfig?: AnalysisInputSnapshot['analysisConfig'],
  ): Promise<AnalysisInputSnapshot> {
    if (flightPlan.routeGeometry === null) throw new AnalysisInputIncompleteException();

    const dependencies = await this.loadDependencies(manager, ownerId, flightPlan);
    const waypoints = await this.waypointStore.list(manager, flightPlan.id);
    let maximumSpeedMps: number;
    try {
      maximumSpeedMps = resolveDroneSpeedLimit(dependencies.drone).maximumSpeedMps;
    } catch {
      throw new AnalysisDroneUnavailableException();
    }
    let calculation: RouteCalculationResponse;
    try {
      calculation = this.routeCalculation.calculate({
        maximumSpeedMps,
        routeVersion: flightPlan.routeVersion,
        waypoints,
      });
    } catch (error: unknown) {
      if (error instanceof AnalysisSnapshotInvalidException) throw error;
      if (error instanceof RouteIncompleteException) throw new AnalysisInputIncompleteException();
      throw new AnalysisCalculationUnavailableException();
    }

    if (calculation.routeVersion !== flightPlan.routeVersion) {
      throw new AnalysisRouteVersionChangedException();
    }

    try {
      return normalizeAnalysisSnapshot({
        analysisConfig:
          ruleConfig ?? (await this.safetyRuleConfig(manager, flightPlan.scheduledAt)),
        battery: {
          effectiveSpecifications: getBatteryEffectiveSpecifications(
            dependencies.battery,
            dependencies.drone,
          ),
          healthPercent: asFiniteNumber(dependencies.battery.healthPercent),
          id: dependencies.battery.id,
          nominalCapacityMilliampHours: asFiniteNumber(dependencies.battery.capacity),
        },
        calculation,
        drone: snapshotDrone(dependencies.drone),
        route: {
          flightPlanId: flightPlan.id,
          reservePercent: asFiniteNumber(flightPlan.reservePercent),
          routeVersion: flightPlan.routeVersion,
          scheduledAt: flightPlan.scheduledAt.toISOString(),
          waypoints: snapshotWaypoints(waypoints),
        },
        snapshotVersion: ANALYSIS_SNAPSHOT_VERSION,
      });
    } catch (error: unknown) {
      if (error instanceof AnalysisSnapshotInvalidException) throw error;
      if (error instanceof SafetyRuleResolutionError) throw error;
      throw new AnalysisSnapshotInvalidException();
    }
  }

  private async safetyRuleConfig(
    manager: EntityManager,
    scheduledAt: Date,
  ): Promise<AnalysisInputSnapshot['analysisConfig']> {
    const ruleSet = await this.safetyRules.resolveFor(scheduledAt, manager);
    return {
      confidencePolicyVersion: ruleSet.confidencePolicyVersion,
      ruleSetEffectiveFrom: ruleSet.effectiveFrom.toISOString(),
      ruleSetEffectiveUntil: ruleSet.effectiveUntil?.toISOString() ?? null,
      ruleSetHash: ruleSet.configHash,
      ruleSetId: ruleSet.id,
      ruleVersion: ruleSet.version,
      scoreFormulaVersion: ruleSet.scoreFormulaVersion,
      statusPolicyVersion: ruleSet.statusPolicyVersion,
      version: ANALYSIS_CONFIG_VERSION,
    };
  }

  private async retryRuleConfig(
    manager: EntityManager,
    analysis: FlightAnalysis,
  ): Promise<AnalysisInputSnapshot['analysisConfig']> {
    const ruleConfig = immutableRetryRuleConfig(analysis);
    const ruleSetId = ruleConfig.ruleSetId!;
    const ruleSetHash = ruleConfig.ruleSetHash!;

    try {
      await this.safetyRules.resolveExact(ruleSetId, ruleConfig.ruleVersion, ruleSetHash, manager);
    } catch (error: unknown) {
      if (error instanceof SafetyRuleResolutionError) {
        throw new SafetyRuleSnapshotHashMismatchException();
      }
      throw error;
    }

    return ruleConfig;
  }

  private async loadOwnedActivePlan(
    manager: EntityManager,
    ownerId: string,
    flightPlanId: string,
  ): Promise<FlightPlan> {
    const flightPlan = await manager
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .where('flightPlan.id = :flightPlanId', { flightPlanId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId })
      .setLock('pessimistic_write')
      .getOne();

    if (flightPlan === null) throw new FlightPlanNotFoundException();
    if (flightPlan.archivedAt !== null) throw new FlightPlanArchivedException();

    return flightPlan;
  }

  private async loadDependencies(
    manager: EntityManager,
    ownerId: string,
    flightPlan: FlightPlan,
  ): Promise<AnalysisDependencies> {
    const drone = await manager
      .getRepository(UserDrone)
      .createQueryBuilder('drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.id = :droneId', { droneId: flightPlan.userDroneId })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL')
      .setLock('pessimistic_write')
      .getOne();
    if (drone === null) throw new AnalysisDroneUnavailableException();

    const battery = await manager
      .getRepository(Battery)
      .createQueryBuilder('battery')
      .where('battery.id = :batteryId', { batteryId: flightPlan.batteryId })
      .andWhere('battery.user_drone_id = :droneId', { droneId: drone.id })
      .andWhere('battery.status = :status', { status: BatteryStatus.ACTIVE })
      .andWhere('battery.archived_at IS NULL')
      .setLock('pessimistic_write')
      .getOne();
    if (battery === null) throw new AnalysisBatteryUnavailableException();

    return { battery, drone };
  }
}
