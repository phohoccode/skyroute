import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { DataSource } from 'typeorm';

import {
  analysisQueueConfig,
  ANALYSIS_JOB_CONTRACT_VERSION,
  ANALYSIS_JOB_NAME,
  ANALYSIS_QUEUE_NAME,
} from '@api/config/analysis-queue.config';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { DeadLetterQueueService } from '@api/common/operations/dead-letter-queue.service';
import { jobBackoffStrategy, withJobTimeout } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import {
  AnalysisProgressStage,
  FlightAnalysisStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import {
  WeatherAnalysisError,
  WeatherAnalysisService,
} from '@api/modules/weather/weather-analysis.service';
import { WeatherEvaluationService } from '@api/modules/weather/weather-evaluation.service';
import { TerrainAnalysisService } from '@api/modules/terrain/terrain-analysis.service';
import { BatteryAnalysisPersistenceService } from '@api/modules/battery-estimation/battery-analysis-persistence.service';
import { BatteryEstimationError } from '@api/modules/battery-estimation/battery-estimation.errors';
import { BatteryEstimationService } from '@api/modules/battery-estimation/battery-estimation.service';
import type { BatteryWeatherInput } from '@api/modules/battery-estimation/battery-estimation.types';
import { SafetyHardRuleEvaluator } from '@api/modules/safety-rules/safety-hard-rule-evaluator.service';
import { SafetyScoringService } from '@api/modules/safety-rules/safety-scoring.service';
import { SafetyRuleEvaluationError } from '@api/modules/safety-rules/safety-rule.errors';
import { AnalysisProviderSnapshot } from './entities/analysis-provider-snapshot.entity';
import { AnalysisProviderType, ProviderFreshnessStatus } from './entities/analysis.enums';
import {
  AnalysisWeatherSnapshot,
  WeatherSampleStatus,
} from './entities/analysis-weather-snapshot.entity';

import { AnalysisJobInvalidException, AnalysisStateConflictException } from './analysis.exceptions';
import {
  createAnalysisJobId,
  type AnalysisJobPayload,
  type AnalysisJobResult,
} from './analysis-job.contract';
import { analysisJobMatchesPayload } from './analysis-queue.service';
import { AnalysisLifecycleService } from './analysis-lifecycle.service';
import { AnalysisQueueService } from './analysis-queue.service';
import {
  RestrictedZoneAnalysisError,
  RestrictedZoneAnalysisProviderService,
} from './restricted-zone-analysis-provider.service';

function isNonRetryable(error: unknown): boolean {
  return (
    error instanceof AnalysisJobInvalidException ||
    error instanceof AnalysisStateConflictException ||
    error instanceof SafetyRuleEvaluationError ||
    (error instanceof WeatherAnalysisError && !error.retryable) ||
    (error instanceof RestrictedZoneAnalysisError && !error.retryable) ||
    error instanceof BatteryEstimationError
  );
}

type AnalysisFailure = Readonly<{ code: string; message: string; retryable: boolean }>;

function toFailure(error: unknown): AnalysisFailure {
  if (error instanceof AnalysisJobInvalidException) {
    return {
      code: 'ANALYSIS_JOB_INVALID',
      message: 'The queued analysis input is no longer valid.',
      retryable: false,
    };
  }

  if (error instanceof AnalysisStateConflictException) {
    return {
      code: 'ANALYSIS_STATE_CONFLICT',
      message: 'The analysis can no longer be processed.',
      retryable: false,
    };
  }

  if (error instanceof RestrictedZoneAnalysisError) {
    return {
      code: error.code,
      message: 'Restricted-zone analysis could not be completed. Try again later.',
      retryable: error.retryable,
    };
  }

  if (error instanceof WeatherAnalysisError) {
    return {
      code: error.code,
      message: 'Weather data could not be collected for this analysis.',
      retryable: error.retryable,
    };
  }

  if (error instanceof BatteryEstimationError) {
    return {
      code: error.code,
      message: 'Battery estimation could not be completed for this analysis.',
      retryable: false,
    };
  }

  if (error instanceof SafetyRuleEvaluationError) {
    return {
      code: error.code,
      message: 'Safety-rule evaluation could not be completed for this analysis.',
      retryable: false,
    };
  }

  return {
    code: 'ANALYSIS_PROCESSING_FAILED',
    message: 'Analysis processing could not be completed. Try again later.',
    retryable: true,
  };
}

@Injectable()
export class AnalysisWorkerService implements OnModuleInit, OnApplicationShutdown {
  private worker: Worker<AnalysisJobPayload, AnalysisJobResult> | undefined;

  public constructor(
    private readonly dataSource: DataSource,
    private readonly lifecycle: AnalysisLifecycleService,
    private readonly queue: AnalysisQueueService,
    private readonly restrictedZones: RestrictedZoneAnalysisProviderService,
    private readonly weather: WeatherAnalysisService,
    private readonly weatherEvaluation: WeatherEvaluationService,
    private readonly terrain: TerrainAnalysisService,
    private readonly batteryEstimation: BatteryEstimationService,
    private readonly batteryPersistence: BatteryAnalysisPersistenceService,
    private readonly safetyRules: SafetyHardRuleEvaluator,
    private readonly safetyScoring: SafetyScoringService,
    private readonly logger: StructuredLoggerService,
    private readonly correlationContext: CorrelationContextService,
    private readonly metrics: OperationalMetricsService,
    private readonly deadLetters: DeadLetterQueueService,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: ConfigType<typeof analysisQueueConfig>,
  ) {}

  public onModuleInit(): void {
    if (!this.queueConfig.workerEnabled) {
      this.logger.warn(
        'Analysis worker is disabled',
        { queue: ANALYSIS_QUEUE_NAME, queuePrefix: this.queueConfig.prefix },
        AnalysisWorkerService.name,
      );
      return;
    }

    this.start();
    void this.recoverOrphanedQueuedAnalyses().catch((error: unknown) => {
      this.logger.error(
        'Queued analysis recovery scan failed',
        undefined,
        { errorType: error instanceof Error ? error.name : typeof error },
        AnalysisWorkerService.name,
      );
    });
  }

  public start(): void {
    if (this.worker !== undefined) return;

    this.worker = new Worker<AnalysisJobPayload, AnalysisJobResult>(
      ANALYSIS_QUEUE_NAME,
      async (job) => {
        const correlationId = job.data.correlationId ?? `analysis-job-${job.id ?? 'unknown'}`;
        return this.correlationContext.run(correlationId, () =>
          withJobTimeout(this.process(job), this.queueConfig.timeoutMs),
        );
      },
      {
        connection: this.queue.getQueue().opts.connection,
        concurrency: this.queueConfig.workerConcurrency,
        prefix: this.queue.getQueue().opts.prefix,
        settings: { backoffStrategy: jobBackoffStrategy },
      },
    );
    this.queue.setWorkerRegistered(true);
    this.logger.log(
      'Analysis worker registered',
      {
        concurrency: this.queueConfig.workerConcurrency,
        queue: ANALYSIS_QUEUE_NAME,
        queuePrefix: this.queueConfig.prefix,
      },
      AnalysisWorkerService.name,
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error(
        'Analysis worker connection failed',
        undefined,
        { errorType: error.name },
        AnalysisWorkerService.name,
      );
    });
  }

  public async pause(): Promise<void> {
    await this.worker?.pause(true);
  }

  public resume(): void {
    this.worker?.resume();
  }

  public async onApplicationShutdown(): Promise<void> {
    this.queue.setWorkerRegistered(false);
    await this.worker?.close();
  }

  private async process(
    job: Job<AnalysisJobPayload, AnalysisJobResult>,
  ): Promise<AnalysisJobResult> {
    this.logger.log(
      'Analysis worker received job',
      {
        analysisId: job.data.analysisId,
        attempt: job.attemptsMade + 1,
        flightPlanId: job.data.flightPlanId,
        jobId: job.id,
      },
      AnalysisWorkerService.name,
    );
    const start = await this.lifecycle.markRunning(job.data.analysisId);
    if (!start.shouldProcess) {
      this.metrics.increment('jobs_idempotent_noop_total', {
        jobName: ANALYSIS_JOB_NAME,
        queue: ANALYSIS_QUEUE_NAME,
        result: 'terminal-state',
      });
      return { analysisId: start.analysis.id, outcome: 'SKIPPED_TERMINAL' };
    }
    this.metrics.increment('jobs_started_total', {
      jobName: ANALYSIS_JOB_NAME,
      queue: ANALYSIS_QUEUE_NAME,
      result: 'started',
    });
    const startedAt = performance.now();

    try {
      await this.assertPayloadMatchesAnalysis(job, start.analysis);
      await this.assertSegmentsMatch(start.analysis);
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.ROUTE_PREPARATION, 35);
      await this.lifecycle.advance(
        start.analysis.id,
        AnalysisProgressStage.RESTRICTED_ZONE_ANALYSIS,
        65,
      );
      const restrictedZoneSummary = await this.restrictedZones.analyze(start.analysis);
      await this.lifecycle.advance(
        start.analysis.id,
        AnalysisProgressStage.WEATHER_DATA_COLLECTION,
        82,
      );
      const weatherSummary = await this.weather.collect(start.analysis, {
        bypassFreshCache: job.data.bypassWeatherCache,
      });
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.WEATHER_EVALUATION, 88);
      const weatherEvaluation = await this.weatherEvaluation.evaluate(start.analysis);
      await this.lifecycle.advance(
        start.analysis.id,
        AnalysisProgressStage.TERRAIN_DATA_COLLECTION,
        91,
      );
      const terrain = await this.terrain.analyze(start.analysis);
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.TERRAIN_EVALUATION, 94);
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.BATTERY_ESTIMATION, 96);
      const batteryEstimate = this.batteryEstimation.estimate({
        analysisId: start.analysis.id,
        inputSnapshot: start.analysis.inputSnapshot,
        payload: null,
        weather: await this.batteryWeather(start.analysis),
      });
      if (batteryEstimate.status === 'UNAVAILABLE') {
        throw new BatteryEstimationError(
          'BATTERY_ESTIMATION_UNAVAILABLE',
          'Battery estimation basis is unavailable.',
        );
      }
      await this.batteryPersistence.persist(start.analysis.id, batteryEstimate);
      await this.lifecycle.advance(
        start.analysis.id,
        AnalysisProgressStage.HARD_RULE_EVALUATION,
        98,
      );
      const safetyEvaluation = await this.safetyRules.evaluate(start.analysis);
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.SAFETY_SCORING, 99);
      const safetyScore = await this.safetyScoring.evaluate(start.analysis);
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.FINALIZING, 99);
      await this.lifecycle.complete(start.analysis.id);
      this.metrics.increment('jobs_completed_total', {
        jobName: ANALYSIS_JOB_NAME,
        queue: ANALYSIS_QUEUE_NAME,
        result: 'completed',
      });
      this.metrics.observe('job_duration_ms', performance.now() - startedAt, {
        jobName: ANALYSIS_JOB_NAME,
        queue: ANALYSIS_QUEUE_NAME,
        result: 'completed',
      });
      this.logger.log(
        'Analysis job completed',
        {
          analysisId: start.analysis.id,
          attempt: job.attemptsMade + 1,
          flightPlanId: start.analysis.flightPlanId,
          inputHashPrefix: start.analysis.inputHash.slice(0, 12),
          jobId: job.id,
          restrictedZoneCandidates: restrictedZoneSummary.candidateCount,
          restrictedZoneFindings: restrictedZoneSummary.findingCount,
          restrictedZoneIntersections: restrictedZoneSummary.intersectedCount,
          restrictedZoneNearby: restrictedZoneSummary.nearbyCount,
          weatherCacheHits: weatherSummary.cacheHits,
          weatherConfidence: weatherEvaluation.confidence.score,
          weatherFindings: weatherEvaluation.findingCount,
          weatherSamples: weatherSummary.sampleCount,
          terrainCoverageRatio: terrain.coverageRatio,
          terrainFindings: terrain.findingCount,
          terrainSamples: terrain.sampleCount,
          terrainStatus: terrain.status,
          batteryConfidence: batteryEstimate.confidence.score,
          batteryFindings: batteryEstimate.blockers.length,
          batteryUpperReserveMargin: batteryEstimate.reserve.upperFinalMargin,
          hardRuleBlockers: safetyEvaluation.blockerCount,
          hardRuleSetVersion: safetyEvaluation.ruleSetVersion,
          safetyScore: safetyScore.safetyScore,
          safetyStatus: safetyScore.safetyStatus,
        },
        AnalysisWorkerService.name,
      );

      return { analysisId: start.analysis.id, outcome: 'COMPLETED' };
    } catch (error: unknown) {
      const finalAttempt =
        isNonRetryable(error) || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (finalAttempt) {
        await this.lifecycle.fail(start.analysis.id, toFailure(error));
        await this.deadLetters.record({
          correlationId: job.data.correlationId,
          errorCode: toFailure(error).code,
          failedAt: new Date().toISOString(),
          jobName: ANALYSIS_JOB_NAME,
          queue: ANALYSIS_QUEUE_NAME,
          replayable: !isNonRetryable(error),
          sourceJobId: String(job.id ?? start.analysis.jobId ?? start.analysis.id),
        });
        this.metrics.increment('jobs_failed_total', {
          errorCategory: toFailure(error).code,
          jobName: ANALYSIS_JOB_NAME,
          queue: ANALYSIS_QUEUE_NAME,
          result: 'exhausted',
        });
      } else {
        this.metrics.increment('jobs_retried_total', {
          errorCategory: toFailure(error).code,
          jobName: ANALYSIS_JOB_NAME,
          queue: ANALYSIS_QUEUE_NAME,
          result: 'retry',
        });
      }
      this.logger.warn(
        'Analysis foundation job did not complete',
        {
          analysisId: start.analysis.id,
          attempt: job.attemptsMade + 1,
          code: toFailure(error).code,
          ...(error instanceof AnalysisJobInvalidException ? { reason: error.reason } : {}),
          ...(error instanceof AnalysisJobInvalidException &&
          error.reason === 'SNAPSHOT_HASH_MISMATCH'
            ? {
                computedInputHashPrefix: sha256CanonicalJson(start.analysis.inputSnapshot).slice(
                  0,
                  12,
                ),
              }
            : {}),
          flightPlanId: start.analysis.flightPlanId,
          inputHashPrefix: start.analysis.inputHash.slice(0, 12),
          jobId: job.id,
        },
        AnalysisWorkerService.name,
      );

      if (isNonRetryable(error)) {
        throw new UnrecoverableError(toFailure(error).code);
      }
      throw error;
    }
  }

  private async recoverOrphanedQueuedAnalyses(): Promise<void> {
    const analyses = await this.dataSource.getRepository(FlightAnalysis).find({
      order: { queuedAt: 'ASC' },
      take: 100,
      where: { status: FlightAnalysisStatus.QUEUED },
    });

    for (const analysis of analyses) {
      try {
        const flightPlan = await this.dataSource
          .getRepository(FlightPlan)
          .findOneByOrFail({ id: analysis.flightPlanId });
        if (await this.hasProcessableJob(analysis, flightPlan.ownerId)) continue;

        const previousJobId = analysis.jobId;
        const jobId = createAnalysisJobId(analysis.id, analysis.inputHash);
        const update = await this.dataSource
          .getRepository(FlightAnalysis)
          .update({ id: analysis.id, status: FlightAnalysisStatus.QUEUED }, { jobId });
        if (update.affected !== 1) continue;

        analysis.jobId = jobId;
        await this.queue.enqueue(analysis, flightPlan.ownerId, null);
        this.logger.warn(
          'Recovered orphaned queued analysis',
          {
            analysisId: analysis.id,
            flightPlanId: analysis.flightPlanId,
            jobId,
            previousJobId,
          },
          AnalysisWorkerService.name,
        );
      } catch (error: unknown) {
        try {
          await this.lifecycle.fail(analysis.id, {
            code: 'ANALYSIS_ENQUEUE_FAILED',
            message: 'Analysis could not be queued. Try again later.',
            retryable: true,
          });
        } catch {
          // The structured recovery error below remains the safe operational signal.
        }
        this.logger.error(
          'Queued analysis recovery failed',
          undefined,
          {
            analysisId: analysis.id,
            errorType: error instanceof Error ? error.name : typeof error,
            flightPlanId: analysis.flightPlanId,
          },
          AnalysisWorkerService.name,
        );
      }
    }
  }

  private async hasProcessableJob(analysis: FlightAnalysis, ownerId: string): Promise<boolean> {
    if (analysis.jobId === null) return false;
    const job = await this.queue.getQueue().getJob(analysis.jobId);
    if (job === undefined) return false;
    const expected: AnalysisJobPayload = {
      analysisId: analysis.id,
      bypassWeatherCache: job.data.bypassWeatherCache,
      contractVersion: ANALYSIS_JOB_CONTRACT_VERSION,
      correlationId: null,
      flightPlanId: analysis.flightPlanId,
      inputHash: analysis.inputHash,
      ownerId,
      routeVersion: analysis.routeVersion,
    };
    if (!analysisJobMatchesPayload(job.data, expected)) return false;
    return ['active', 'delayed', 'prioritized', 'waiting', 'waiting-children'].includes(
      await job.getState(),
    );
  }

  private async assertSegmentsMatch(analysis: FlightAnalysis): Promise<void> {
    const segmentCount = await this.dataSource.getRepository(AnalysisSegment).count({
      where: { flightAnalysisId: analysis.id },
    });

    if (segmentCount !== analysis.inputSnapshot.calculation.segments.length) {
      throw new AnalysisJobInvalidException('SEGMENT_COUNT_MISMATCH');
    }
  }

  private async batteryWeather(analysis: FlightAnalysis): Promise<BatteryWeatherInput | null> {
    const provider = await this.dataSource.getRepository(AnalysisProviderSnapshot).findOne({
      where: { flightAnalysisId: analysis.id, providerType: AnalysisProviderType.WEATHER },
    });
    const snapshots = await this.dataSource.getRepository(AnalysisWeatherSnapshot).find({
      order: { targetAt: 'ASC', id: 'ASC' },
      where: { flightAnalysisId: analysis.id },
    });
    if (provider === null || snapshots.length === 0) return null;

    const coverage = provider.coverageMetadata?.status;
    const coverageStatus =
      coverage === 'SUCCEEDED' ? 'COMPLETE' : coverage === 'PARTIAL' ? 'PARTIAL' : 'UNAVAILABLE';
    const freshnessStatus =
      provider.freshnessStatus === ProviderFreshnessStatus.FRESH
        ? 'FRESH'
        : provider.freshnessStatus === ProviderFreshnessStatus.STALE
          ? 'STALE'
          : 'UNAVAILABLE';
    const segments = new Map(
      analysis.inputSnapshot.calculation.segments.map((segment) => [segment.index, segment]),
    );
    const sampleCounts = new Map<number, number>();
    for (const snapshot of snapshots) {
      if (snapshot.segmentIndex !== null) {
        sampleCounts.set(snapshot.segmentIndex, (sampleCounts.get(snapshot.segmentIndex) ?? 0) + 1);
      }
    }
    const value = (snapshot: AnalysisWeatherSnapshot, key: string): number | null => {
      const conditions = snapshot.normalizedPayload?.conditions;
      if (typeof conditions !== 'object' || conditions === null) return null;
      const candidate = (conditions as Record<string, unknown>)[key];
      return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null;
    };
    return {
      confidenceScore: provider.qualityMetadata?.confidence ?? null,
      coverageStatus,
      freshnessStatus,
      samples: snapshots.map((snapshot) => {
        const segment =
          snapshot.segmentIndex === null ? undefined : segments.get(snapshot.segmentIndex);
        const count =
          snapshot.segmentIndex === null ? 1 : (sampleCounts.get(snapshot.segmentIndex) ?? 1);
        const unavailable =
          snapshot.status === WeatherSampleStatus.FAILED ||
          snapshot.status === WeatherSampleStatus.UNSUPPORTED;
        return {
          durationSeconds: Math.max(
            0,
            (segment?.travelSeconds ??
              analysis.inputSnapshot.calculation.kpis.totalMissionSeconds) / count,
          ),
          gustMetersPerSecond: unavailable ? null : value(snapshot, 'windGustMetersPerSecond'),
          segmentIndex: snapshot.segmentIndex,
          sustainedWindMetersPerSecond: unavailable
            ? null
            : value(snapshot, 'windSpeedMetersPerSecond'),
          temperatureCelsius: unavailable ? null : value(snapshot, 'temperatureCelsius'),
        };
      }),
      sourceAnalysisId: analysis.id,
    };
  }

  private async assertPayloadMatchesAnalysis(
    job: Job<AnalysisJobPayload, AnalysisJobResult>,
    analysis: FlightAnalysis,
  ): Promise<void> {
    const payload = job.data;
    const flightPlan = await this.dataSource.getRepository(FlightPlan).findOne({
      select: { id: true, ownerId: true },
      where: { id: analysis.flightPlanId },
    });

    const invalidReason =
      job.id !== analysis.jobId
        ? 'JOB_ID_MISMATCH'
        : job.name !== ANALYSIS_JOB_NAME
          ? 'JOB_NAME_MISMATCH'
          : flightPlan === null
            ? 'FLIGHT_PLAN_MISSING'
            : flightPlan.ownerId !== payload.ownerId
              ? 'OWNER_MISMATCH'
              : payload.analysisId !== analysis.id
                ? 'ANALYSIS_ID_MISMATCH'
                : payload.contractVersion !== analysis.jobContractVersion
                  ? 'CONTRACT_VERSION_MISMATCH'
                  : payload.flightPlanId !== analysis.flightPlanId
                    ? 'FLIGHT_PLAN_ID_MISMATCH'
                    : payload.inputHash !== analysis.inputHash
                      ? 'INPUT_HASH_MISMATCH'
                      : payload.routeVersion !== analysis.routeVersion
                        ? 'ROUTE_VERSION_MISMATCH'
                        : analysis.inputSnapshot.route.flightPlanId !== analysis.flightPlanId
                          ? 'SNAPSHOT_PLAN_MISMATCH'
                          : analysis.inputSnapshot.route.routeVersion !== analysis.routeVersion
                            ? 'SNAPSHOT_ROUTE_VERSION_MISMATCH'
                            : sha256CanonicalJson(analysis.inputSnapshot) !== analysis.inputHash
                              ? 'SNAPSHOT_HASH_MISMATCH'
                              : undefined;

    if (invalidReason !== undefined) throw new AnalysisJobInvalidException(invalidReason);
  }
}
