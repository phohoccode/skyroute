import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightAnalysisStatus } from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import type {
  CreateFlightLogDto,
  FlightLogId,
  ListFlightLogsDto,
  MarkFlightLogInvalidDto,
  UpdateFlightLogDto,
} from './dto/flight-log.dto';
import {
  FlightLogProcessingStatus,
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogScanStatus,
  FlightLogSourceType,
  PredictionSelectionSource,
} from './entities/flight-log.enums';
import { FlightLog } from './entities/flight-log.entity';
import { FlightLogProcessingRun } from './entities/flight-log-processing-run.entity';
import { FlightLogSample } from './entities/flight-log-sample.entity';
import { PredictionMetric } from './entities/prediction-metric.entity';
import {
  FlightLogAnalysisNotFoundException,
  FlightLogAnalysisNotCompletedException,
  FlightLogAnalysisPlanMismatchException,
  FlightLogAnalysisRouteVersionMismatchException,
  FlightLogConfirmationIncompleteException,
  FlightLogInvalidBatteryRangeException,
  FlightLogInvalidTimestampRangeException,
  FlightLogNotFoundException,
  FlightLogPlanNotFoundException,
  FlightLogPredictionDataIncompleteException,
  FlightLogStatusTransitionInvalidException,
} from './flight-log.exceptions';
import { buildPredictionMetricRows } from './flight-log-prediction-metrics';
import {
  createPredictionReferenceSnapshot,
  hasComparablePrediction,
} from './flight-log-prediction-reference';

const SCHEMA_VERSION = 'flight-log-schema-mvp-v1';

export type FlightLogResponse = Readonly<{
  actual: Readonly<{
    batteryConsumedPercent: string | null;
    batteryEndPercent: string | null;
    batteryStartPercent: string | null;
    distanceMeters: string | null;
    durationSeconds: string | null;
    endedAt: Date | null;
    startedAt: Date;
  }>;
  analysisId: string | null;
  createdAt: Date;
  flightPlan: Readonly<{ id: string; name: string; routeVersion: number }>;
  flightPlanId: string;
  id: string;
  notes: string | null;
  predictionAvailable: boolean;
  predictionSelectionSource: PredictionSelectionSource;
  predictionSnapshot: FlightLog['predictionSnapshot'];
  processing: Readonly<{
    completedAt: Date | null;
    failureCode: string | null;
    revision: number;
    startedAt: Date | null;
    status: FlightLogProcessingStatus;
    summary: Readonly<Record<string, unknown>>;
  }> | null;
  quality: Readonly<{
    notes: string | null;
    reasonCode: string;
    source: FlightLogQualitySource;
    status: FlightLogQualityStatus;
    updatedAt: Date;
  }>;
  securityScan: Readonly<{
    assurance: 'LEGACY_TRUSTED' | 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE';
    completedAt: Date | null;
    parsingStarted: boolean;
    reasonCode: string | null;
    retryAvailable: false;
    startedAt: Date | null;
    status: FlightLogScanStatus;
  }> | null;
  sourceType: FlightLogSourceType;
  title: string;
  updatedAt: Date;
}>;

export type FlightLogDetailResponse = FlightLogResponse &
  Readonly<{
    confirmationEligibility: FlightLogConfirmationEligibility;
    metrics: readonly Readonly<{
      absoluteError: string | null;
      actualValue: string | null;
      calculationVersion: string;
      code: string;
      percentageError: string | null;
      predictedValue: string | null;
      qualityEligible: boolean;
      status: string;
      unit: string;
    }>[];
    readyForConfirmation: boolean;
    sampleCount: number;
    sourceFile: Readonly<{
      checksumPrefix: string;
      filename: string;
      schemaVersion: string;
      sizeBytes: number;
      uploadedAt: Date;
    }> | null;
    validationSummary: FlightLog['validationSummary'];
  }>;

export type FlightLogConfirmationReasonCode =
  | 'ACTUAL_BATTERY_MISSING'
  | 'ACTUAL_DISTANCE_MISSING'
  | 'ACTUAL_DURATION_MISSING'
  | 'ANALYSIS_ROUTE_VERSION_MISMATCH'
  | 'CSV_PROCESSING_INCOMPLETE'
  | 'CSV_SECURITY_SCAN_INCOMPLETE'
  | 'GPS_ANOMALY_REVIEW_REQUIRED'
  | 'MISSING_ANALYSIS'
  | 'MISSING_PREDICTED_DATA';

export type FlightLogConfirmationEligibility = Readonly<{
  primaryReason: FlightLogConfirmationReasonCode | null;
  reasons: readonly FlightLogConfirmationReasonCode[];
  status: 'BLOCKED' | 'ELIGIBLE' | 'PROCESSING';
}>;

@Injectable()
export class FlightLogsService {
  public constructor(private readonly dataSource: DataSource) {}

  public async create(
    principal: AuthenticatedPrincipal,
    input: CreateFlightLogDto,
  ): Promise<FlightLogResponse> {
    return this.dataSource.transaction(async (manager) => {
      const plan = await this.loadOwnedPlan(manager, input.flightPlanId, principal.userId);
      const reference = await this.resolveReference(
        manager,
        plan,
        principal.userId,
        input.analysisId,
      );
      const log = manager.getRepository(FlightLog).create({
        actualBatteryConsumedPercent: input.actualBatteryConsumedPercent?.toFixed(2) ?? null,
        actualBatteryEndPercent: input.actualBatteryEndPercent?.toFixed(2) ?? null,
        actualBatteryStartPercent: input.actualBatteryStartPercent?.toFixed(2) ?? null,
        actualDistanceMeters: input.actualDistanceMeters?.toFixed(3) ?? null,
        actualDurationSeconds: input.actualDurationSeconds?.toFixed(3) ?? null,
        analysisId: reference.analysis?.id ?? null,
        archivedAt: null,
        endedAt: input.endedAt === undefined ? null : new Date(input.endedAt),
        flightPlan: plan,
        flightPlanId: plan.id,
        notes: input.notes ?? null,
        originalFileReference: null,
        ownerId: principal.userId,
        predictionSelectionSource: reference.source,
        predictionSnapshot: reference.snapshot,
        qualityNotes: null,
        qualityReasonCode: 'USER_CONFIRMATION_REQUIRED',
        qualitySource: FlightLogQualitySource.SYSTEM,
        qualityStatus: FlightLogQualityStatus.INCOMPLETE,
        qualityUpdatedAt: new Date(),
        schemaVersion: SCHEMA_VERSION,
        sourceType: FlightLogSourceType.MANUAL,
        startedAt: new Date(input.startedAt),
        title: input.title,
        validationSummary: { reasons: [], version: SCHEMA_VERSION },
      });
      this.normalize(log);
      this.setIncomplete(log, 'USER_CONFIRMATION_REQUIRED');
      const saved = await manager.getRepository(FlightLog).save(log);
      await this.syncPredictionMetrics(manager, saved);
      return this.toResponse(saved);
    });
  }

  public async list(
    principal: AuthenticatedPrincipal,
    input: ListFlightLogsDto,
  ): Promise<
    Readonly<{ items: readonly FlightLogResponse[]; page: number; pageSize: number; total: number }>
  > {
    const query = this.dataSource
      .getRepository(FlightLog)
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.flightPlan', 'flightPlan')
      .leftJoinAndSelect(
        'log.processingRuns',
        'processingRun',
        'processingRun.revision = log.processing_revision',
      )
      .leftJoinAndSelect('log.sourceFiles', 'sourceFile')
      .where('log.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('log.archived_at IS NULL')
      .orderBy('log.created_at', 'DESC')
      .addOrderBy('log.id', 'DESC');
    if (input.flightPlanId !== undefined)
      query.andWhere('log.flight_plan_id = :flightPlanId', { flightPlanId: input.flightPlanId });
    if (input.qualityStatus !== undefined)
      query.andWhere('log.quality_status = :qualityStatus', { qualityStatus: input.qualityStatus });
    if (input.sourceType !== undefined)
      query.andWhere('log.source_type = :sourceType', { sourceType: input.sourceType });
    if (input.processingStatus !== undefined)
      query.andWhere('processingRun.status = :processingStatus', {
        processingStatus: input.processingStatus,
      });
    if (input.search !== undefined)
      query.andWhere('LOWER(log.title) LIKE LOWER(:search)', { search: `%${input.search}%` });
    if (input.from !== undefined)
      query.andWhere('log.started_at >= :from', { from: new Date(input.from) });
    if (input.to !== undefined) query.andWhere('log.started_at <= :to', { to: new Date(input.to) });
    const total = await query.clone().getCount();
    query.skip((input.page - 1) * input.pageSize).take(input.pageSize);
    return {
      items: (await query.getMany()).map((log) => this.toResponse(log)),
      page: input.page,
      pageSize: input.pageSize,
      total,
    };
  }

  public async getById(
    principal: AuthenticatedPrincipal,
    id: FlightLogId,
  ): Promise<FlightLogDetailResponse> {
    const log = await this.loadOwnedLogWithDetail(id, principal.userId);
    const sampleCount = await this.dataSource
      .getRepository(FlightLogSample)
      .countBy({ flightLogId: id });
    return this.toDetailResponse(log, sampleCount);
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: FlightLogId,
    input: UpdateFlightLogDto,
  ): Promise<FlightLogResponse> {
    return this.dataSource.transaction(async (manager) => {
      const log = await this.loadOwnedLog(manager, id, principal.userId, true);
      if (log.qualityStatus !== FlightLogQualityStatus.INCOMPLETE)
        throw new FlightLogStatusTransitionInvalidException();
      const mappingFields = new Set(['analysisId', 'flightPlanId']);
      if (
        log.sourceType !== FlightLogSourceType.MANUAL &&
        Object.keys(input).some((field) => !mappingFields.has(field))
      )
        throw new FlightLogStatusTransitionInvalidException();
      const previousMapping = { analysisId: log.analysisId, flightPlanId: log.flightPlanId };
      let plan = log.flightPlan;
      if (input.flightPlanId !== undefined && input.flightPlanId !== log.flightPlanId) {
        plan = await this.loadOwnedPlan(manager, input.flightPlanId, principal.userId);
        log.flightPlanId = plan.id;
        log.flightPlan = plan;
      }
      const mappingChanged =
        input.analysisId !== undefined ||
        (input.flightPlanId !== undefined && input.flightPlanId !== previousMapping.flightPlanId);
      if (mappingChanged) {
        const reference = await this.resolveReference(
          manager,
          plan,
          principal.userId,
          input.analysisId ?? null,
        );
        log.analysisId = reference.analysis?.id ?? null;
        log.predictionSelectionSource = reference.source;
        log.predictionSnapshot = reference.snapshot;
      }
      if (input.title !== undefined) log.title = input.title;
      if (input.startedAt !== undefined) log.startedAt = new Date(input.startedAt);
      if (input.endedAt !== undefined)
        log.endedAt = input.endedAt === null ? null : new Date(input.endedAt);
      if (input.actualDurationSeconds !== undefined)
        log.actualDurationSeconds =
          input.actualDurationSeconds === null ? null : input.actualDurationSeconds.toFixed(3);
      if (input.actualDistanceMeters !== undefined)
        log.actualDistanceMeters =
          input.actualDistanceMeters === null ? null : input.actualDistanceMeters.toFixed(3);
      if (input.actualBatteryStartPercent !== undefined)
        log.actualBatteryStartPercent =
          input.actualBatteryStartPercent === null
            ? null
            : input.actualBatteryStartPercent.toFixed(2);
      if (input.actualBatteryEndPercent !== undefined)
        log.actualBatteryEndPercent =
          input.actualBatteryEndPercent === null ? null : input.actualBatteryEndPercent.toFixed(2);
      if (input.actualBatteryConsumedPercent !== undefined)
        log.actualBatteryConsumedPercent =
          input.actualBatteryConsumedPercent === null
            ? null
            : input.actualBatteryConsumedPercent.toFixed(2);
      if (input.notes !== undefined) log.notes = input.notes;
      if (log.sourceType === FlightLogSourceType.MANUAL) this.normalize(log);
      if (
        previousMapping.analysisId !== log.analysisId ||
        previousMapping.flightPlanId !== log.flightPlanId
      ) {
        const mappingHistory: unknown = log.validationSummary.mappingHistory;
        const history: readonly unknown[] = Array.isArray(mappingHistory) ? mappingHistory : [];
        log.validationSummary = {
          ...log.validationSummary,
          mappingHistory: [
            ...history,
            {
              actorUserId: principal.userId,
              at: new Date().toISOString(),
              from: previousMapping,
              to: { analysisId: log.analysisId, flightPlanId: log.flightPlanId },
            },
          ],
        };
      }
      this.setIncomplete(log, 'USER_CONFIRMATION_REQUIRED');
      const saved = await manager.getRepository(FlightLog).save(log);
      await this.syncPredictionMetrics(manager, saved);
      return this.toResponse(saved);
    });
  }

  public async confirm(
    principal: AuthenticatedPrincipal,
    id: FlightLogId,
  ): Promise<FlightLogResponse> {
    return this.dataSource.transaction(async (manager) => {
      const log = await this.loadOwnedLog(manager, id, principal.userId, true);
      if (log.qualityStatus === FlightLogQualityStatus.INVALID)
        throw new FlightLogStatusTransitionInvalidException();
      if (log.qualityStatus === FlightLogQualityStatus.CONFIRMED) return this.toResponse(log);
      this.normalize(log);
      const reasons = this.confirmationEligibility(log).reasons;
      if (reasons.length > 0) {
        this.setIncomplete(log, reasons[0]);
        await manager.getRepository(FlightLog).save(log);
        throw new FlightLogConfirmationIncompleteException(reasons);
      }
      log.qualityStatus = FlightLogQualityStatus.CONFIRMED;
      log.qualityReasonCode = 'FLIGHT_LOG_CONFIRMED';
      log.qualitySource = FlightLogQualitySource.USER;
      log.qualityUpdatedAt = new Date();
      log.validationSummary = {
        ...log.validationSummary,
        confirmation: { reasons: [], version: SCHEMA_VERSION },
      };
      await manager
        .getRepository(PredictionMetric)
        .update({ flightLogId: log.id }, { qualityEligible: true });
      return this.toResponse(await manager.getRepository(FlightLog).save(log));
    });
  }

  public async markInvalid(
    principal: AuthenticatedPrincipal,
    id: FlightLogId,
    input: MarkFlightLogInvalidDto,
  ): Promise<FlightLogResponse> {
    return this.dataSource.transaction(async (manager) => {
      const log = await this.loadOwnedLog(manager, id, principal.userId, true);
      if (log.qualityStatus === FlightLogQualityStatus.INVALID) return this.toResponse(log);
      log.qualityStatus = FlightLogQualityStatus.INVALID;
      log.qualityReasonCode = input.reasonCode;
      log.qualityNotes = input.notes ?? null;
      log.qualitySource = FlightLogQualitySource.USER;
      log.qualityUpdatedAt = new Date();
      log.validationSummary = {
        ...log.validationSummary,
        quality: { reasons: [input.reasonCode], version: SCHEMA_VERSION },
      };
      await manager
        .getRepository(PredictionMetric)
        .update({ flightLogId: log.id }, { qualityEligible: false });
      return this.toResponse(await manager.getRepository(FlightLog).save(log));
    });
  }

  private normalize(log: FlightLog): void {
    if (log.endedAt !== null) {
      const derived = (log.endedAt.getTime() - log.startedAt.getTime()) / 1_000;
      if (
        derived <= 0 ||
        (log.actualDurationSeconds !== null &&
          Math.abs(Number(log.actualDurationSeconds) - derived) > 0.001)
      )
        throw new FlightLogInvalidTimestampRangeException();
      log.actualDurationSeconds = derived.toFixed(3);
    }
    if (log.actualBatteryStartPercent !== null && log.actualBatteryEndPercent !== null) {
      if (Number(log.actualBatteryStartPercent) < Number(log.actualBatteryEndPercent))
        throw new FlightLogInvalidBatteryRangeException();
      log.actualBatteryConsumedPercent = (
        Number(log.actualBatteryStartPercent) - Number(log.actualBatteryEndPercent)
      ).toFixed(2);
    }
  }

  private confirmationReasons(log: FlightLog): FlightLogConfirmationReasonCode[] {
    const reasons: FlightLogConfirmationReasonCode[] = [];
    if (log.analysisId === null || log.predictionSnapshot === null)
      reasons.push('MISSING_ANALYSIS');
    else {
      if (log.predictionSnapshot.routeVersion !== log.flightPlan.routeVersion)
        reasons.push('ANALYSIS_ROUTE_VERSION_MISMATCH');
      if (!hasComparablePrediction(log.predictionSnapshot)) reasons.push('MISSING_PREDICTED_DATA');
    }
    const processing = this.latestProcessingRun(log.processingRuns ?? []);
    if (
      log.sourceType === FlightLogSourceType.CSV_UPLOAD &&
      processing?.status !== FlightLogProcessingStatus.COMPLETED
    )
      reasons.push('CSV_PROCESSING_INCOMPLETE');
    const source = log.sourceFiles?.at(0);
    if (
      log.sourceType === FlightLogSourceType.CSV_UPLOAD &&
      source?.scanStatus !== FlightLogScanStatus.CLEAN &&
      source?.scanStatus !== FlightLogScanStatus.LEGACY_TRUSTED
    )
      reasons.push('CSV_SECURITY_SCAN_INCOMPLETE');
    if (this.hasGpsJumpWarning(log.validationSummary)) reasons.push('GPS_ANOMALY_REVIEW_REQUIRED');
    if (log.actualDurationSeconds === null) reasons.push('ACTUAL_DURATION_MISSING');
    if (log.actualDistanceMeters === null) reasons.push('ACTUAL_DISTANCE_MISSING');
    if (log.actualBatteryStartPercent === null || log.actualBatteryEndPercent === null)
      reasons.push('ACTUAL_BATTERY_MISSING');
    return reasons;
  }

  private confirmationEligibility(log: FlightLog): FlightLogConfirmationEligibility {
    const reasons = this.confirmationReasons(log);
    const processingReasons: readonly FlightLogConfirmationReasonCode[] = [
      'CSV_PROCESSING_INCOMPLETE',
      'CSV_SECURITY_SCAN_INCOMPLETE',
    ];
    return {
      primaryReason: reasons[0] ?? null,
      reasons,
      status:
        reasons.length === 0
          ? 'ELIGIBLE'
          : reasons.some((reason) => processingReasons.includes(reason))
            ? 'PROCESSING'
            : 'BLOCKED',
    };
  }

  private setIncomplete(log: FlightLog, reason: string): void {
    log.qualityStatus = FlightLogQualityStatus.INCOMPLETE;
    log.qualityReasonCode = reason;
    log.qualitySource = FlightLogQualitySource.SYSTEM;
    log.qualityUpdatedAt = new Date();
    log.validationSummary = {
      ...log.validationSummary,
      confirmation: { reasons: this.confirmationReasons(log), version: SCHEMA_VERSION },
    };
  }

  private async loadOwnedPlan(
    manager: EntityManager,
    id: string,
    ownerId: string,
  ): Promise<FlightPlan> {
    const plan = await manager
      .getRepository(FlightPlan)
      .createQueryBuilder('plan')
      .where('plan.id = :id', { id })
      .andWhere('plan.owner_id = :ownerId', { ownerId })
      .andWhere('plan.archived_at IS NULL')
      .getOne();
    if (plan === null) throw new FlightLogPlanNotFoundException();
    return plan;
  }

  private async loadOwnedLog(
    manager: EntityManager,
    id: string,
    ownerId: string,
    lock = false,
  ): Promise<FlightLog> {
    const query = manager
      .getRepository(FlightLog)
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.flightPlan', 'flightPlan')
      .leftJoinAndSelect('log.processingRuns', 'processingRun')
      .leftJoinAndSelect('log.sourceFiles', 'sourceFile')
      .where('log.id = :id', { id })
      .andWhere('log.owner_id = :ownerId', { ownerId })
      .andWhere('log.archived_at IS NULL');
    if (lock) query.setLock('pessimistic_write');
    const log = await query.getOne();
    if (log === null) throw new FlightLogNotFoundException();
    return log;
  }

  private async loadOwnedLogWithDetail(id: FlightLogId, ownerId: string): Promise<FlightLog> {
    const log = await this.dataSource
      .getRepository(FlightLog)
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.flightPlan', 'flightPlan')
      .leftJoinAndSelect('log.processingRuns', 'processingRun')
      .leftJoinAndSelect('log.sourceFiles', 'sourceFile')
      .leftJoinAndSelect('log.predictionMetrics', 'metric')
      .where('log.id = :id', { id })
      .andWhere('log.owner_id = :ownerId', { ownerId })
      .andWhere('log.archived_at IS NULL')
      .orderBy('processingRun.revision', 'DESC')
      .addOrderBy('sourceFile.created_at', 'DESC')
      .addOrderBy('metric.metric_code', 'ASC')
      .getOne();
    if (log === null) throw new FlightLogNotFoundException();
    return log;
  }

  private async resolveReference(
    manager: EntityManager,
    plan: FlightPlan,
    ownerId: string,
    requestedId?: string | null,
  ): Promise<
    Readonly<{
      analysis: FlightAnalysis | null;
      snapshot: FlightLog['predictionSnapshot'];
      source: PredictionSelectionSource;
    }>
  > {
    if (requestedId === null || requestedId === undefined)
      return { analysis: null, snapshot: null, source: PredictionSelectionSource.NONE };
    const analysis = await manager
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .innerJoin('analysis.flightPlan', 'plan')
      .where('analysis.id = :analysisId', { analysisId: requestedId })
      .andWhere('plan.owner_id = :ownerId', { ownerId })
      .getOne();
    if (analysis === null) throw new FlightLogAnalysisNotFoundException();
    if (analysis.flightPlanId !== plan.id) throw new FlightLogAnalysisPlanMismatchException();
    if (analysis.status !== FlightAnalysisStatus.COMPLETED)
      throw new FlightLogAnalysisNotCompletedException();
    if (analysis.routeVersion !== plan.routeVersion)
      throw new FlightLogAnalysisRouteVersionMismatchException();
    const batteryEstimate = await manager.getRepository(AnalysisBatteryEstimate).findOne({
      where: { flightAnalysisId: analysis.id },
    });
    const snapshot = createPredictionReferenceSnapshot(analysis, batteryEstimate);
    if (!hasComparablePrediction(snapshot)) throw new FlightLogPredictionDataIncompleteException();
    return {
      analysis,
      snapshot,
      source: PredictionSelectionSource.EXPLICIT,
    };
  }

  private toResponse(log: FlightLog): FlightLogResponse {
    const processing = this.latestProcessingRun(log.processingRuns ?? []);
    const source = log.sourceFiles?.at(0) ?? null;
    return {
      actual: {
        batteryConsumedPercent: log.actualBatteryConsumedPercent,
        batteryEndPercent: log.actualBatteryEndPercent,
        batteryStartPercent: log.actualBatteryStartPercent,
        distanceMeters: log.actualDistanceMeters,
        durationSeconds: log.actualDurationSeconds,
        endedAt: log.endedAt,
        startedAt: log.startedAt,
      },
      analysisId: log.analysisId,
      createdAt: log.createdAt,
      flightPlan: {
        id: log.flightPlanId,
        name: log.flightPlan?.name ?? 'Flight plan unavailable',
        routeVersion: log.flightPlan?.routeVersion ?? 0,
      },
      flightPlanId: log.flightPlanId,
      id: log.id,
      notes: log.notes,
      predictionAvailable: log.predictionSnapshot !== null,
      predictionSelectionSource: log.predictionSelectionSource,
      predictionSnapshot: log.predictionSnapshot,
      processing:
        processing === null
          ? null
          : {
              completedAt: processing.completedAt,
              failureCode: processing.failureCode,
              revision: processing.revision,
              startedAt: processing.startedAt,
              status: processing.status,
              summary: this.safeProcessingSummary(processing.summary),
            },
      quality: {
        notes: log.qualityNotes,
        reasonCode: log.qualityReasonCode,
        source: log.qualitySource,
        status: log.qualityStatus,
        updatedAt: log.qualityUpdatedAt,
      },
      securityScan:
        source === null
          ? null
          : {
              assurance: resolveScanAssurance(source.scanStatus, source.scanProvider),
              completedAt: source.scanCompletedAt,
              parsingStarted: processing !== null,
              reasonCode: source.scanReasonCode,
              retryAvailable: false,
              startedAt: source.scanStartedAt,
              status: source.scanStatus,
            },
      sourceType: log.sourceType,
      title: log.title,
      updatedAt: log.updatedAt,
    };
  }

  private toDetailResponse(log: FlightLog, sampleCount: number): FlightLogDetailResponse {
    const source = log.sourceFiles?.at(0) ?? null;
    const response = this.toResponse(log);
    return {
      ...response,
      confirmationEligibility: this.confirmationEligibility(log),
      metrics: (log.predictionMetrics ?? []).map((metric) => ({
        absoluteError: metric.absoluteError,
        actualValue: metric.actualValue,
        calculationVersion: metric.calculationVersion,
        code: metric.metricCode,
        percentageError: metric.percentageError,
        predictedValue: metric.predictedValue,
        qualityEligible: metric.qualityEligible,
        status: metric.metricStatus,
        unit: metric.unit,
      })),
      readyForConfirmation:
        response.quality.status === FlightLogQualityStatus.INCOMPLETE &&
        this.confirmationEligibility(log).status === 'ELIGIBLE',
      sampleCount,
      sourceFile:
        source === null
          ? null
          : {
              checksumPrefix: source.checksum.slice(0, 12),
              filename: source.originalFilename,
              schemaVersion: source.csvSchemaVersion,
              sizeBytes: Number(source.fileSizeBytes),
              uploadedAt: source.createdAt,
            },
      validationSummary: log.validationSummary,
    };
  }

  private async syncPredictionMetrics(manager: EntityManager, log: FlightLog): Promise<void> {
    await manager
      .getRepository(PredictionMetric)
      .upsert(buildPredictionMetricRows(log), ['flightLogId', 'metricCode', 'calculationVersion']);
  }

  private latestProcessingRun(
    runs: readonly FlightLogProcessingRun[],
  ): FlightLogProcessingRun | null {
    return runs.reduce<FlightLogProcessingRun | null>(
      (latest, run) => (latest === null || run.revision > latest.revision ? run : latest),
      null,
    );
  }

  private hasGpsJumpWarning(summary: FlightLog['validationSummary']): boolean {
    const counts = summary.issueCounts;
    return (
      typeof counts === 'object' &&
      counts !== null &&
      'CSV_GPS_JUMP_SUSPECTED' in counts &&
      Number(counts.CSV_GPS_JUMP_SUSPECTED) > 0
    );
  }

  private safeProcessingSummary(
    summary: Readonly<Record<string, unknown>>,
  ): Readonly<Record<string, unknown>> {
    return Object.fromEntries(Object.entries(summary).filter(([key]) => key !== 'sourceChecksum'));
  }
}

export function resolveScanAssurance(
  status: FlightLogScanStatus,
  provider: string | null,
): 'LEGACY_TRUSTED' | 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE' {
  if (status === FlightLogScanStatus.LEGACY_TRUSTED) return 'LEGACY_TRUSTED';
  if (provider === 'DETERMINISTIC_TEST') return 'TEST_SCANNER';
  if (
    provider === 'CLAMAV' &&
    (status === FlightLogScanStatus.CLEAN || status === FlightLogScanStatus.INFECTED)
  ) {
    return 'LIVE_ANTIVIRUS';
  }
  return 'UNAVAILABLE';
}
