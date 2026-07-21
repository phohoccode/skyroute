import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { DataSource } from 'typeorm';

import {
  analysisQueueConfig,
  ANALYSIS_JOB_NAME,
  ANALYSIS_QUEUE_NAME,
} from '@api/config/analysis-queue.config';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import { AnalysisProgressStage } from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import {
  WeatherAnalysisError,
  WeatherAnalysisService,
} from '@api/modules/weather/weather-analysis.service';
import { WeatherEvaluationService } from '@api/modules/weather/weather-evaluation.service';
import { TerrainAnalysisService } from '@api/modules/terrain/terrain-analysis.service';

import { AnalysisJobInvalidException, AnalysisStateConflictException } from './analysis.exceptions';
import { type AnalysisJobPayload, type AnalysisJobResult } from './analysis-job.contract';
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
    (error instanceof WeatherAnalysisError && !error.retryable) ||
    (error instanceof RestrictedZoneAnalysisError && !error.retryable)
  );
}

function toFailure(error: unknown): Readonly<{ code: string; message: string }> {
  if (error instanceof AnalysisJobInvalidException) {
    return {
      code: 'ANALYSIS_JOB_INVALID',
      message: 'The queued analysis input is no longer valid.',
    };
  }

  if (error instanceof AnalysisStateConflictException) {
    return { code: 'ANALYSIS_STATE_CONFLICT', message: 'The analysis can no longer be processed.' };
  }

  if (error instanceof RestrictedZoneAnalysisError) {
    return {
      code: error.code,
      message: 'Restricted-zone analysis could not be completed. Try again later.',
    };
  }

  if (error instanceof WeatherAnalysisError) {
    return { code: error.code, message: 'Weather data could not be collected for this analysis.' };
  }

  return {
    code: 'ANALYSIS_PROCESSING_FAILED',
    message: 'Analysis processing could not be completed. Try again later.',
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
    private readonly logger: StructuredLoggerService,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: ConfigType<typeof analysisQueueConfig>,
  ) {}

  public onModuleInit(): void {
    if (!this.queueConfig.workerEnabled) return;

    this.start();
  }

  public start(): void {
    if (this.worker !== undefined) return;

    this.worker = new Worker<AnalysisJobPayload, AnalysisJobResult>(
      ANALYSIS_QUEUE_NAME,
      async (job) => this.process(job),
      {
        connection: this.queue.getQueue().opts.connection,
        concurrency: this.queueConfig.workerConcurrency,
        prefix: this.queue.getQueue().opts.prefix,
      },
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
    await this.worker?.close();
  }

  private async process(
    job: Job<AnalysisJobPayload, AnalysisJobResult>,
  ): Promise<AnalysisJobResult> {
    const start = await this.lifecycle.markRunning(job.data.analysisId);
    if (!start.shouldProcess) {
      return { analysisId: start.analysis.id, outcome: 'SKIPPED_TERMINAL' };
    }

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
      await this.lifecycle.advance(start.analysis.id, AnalysisProgressStage.FINALIZING, 96);
      await this.lifecycle.complete(start.analysis.id);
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
        },
        AnalysisWorkerService.name,
      );

      return { analysisId: start.analysis.id, outcome: 'COMPLETED' };
    } catch (error: unknown) {
      const finalAttempt =
        isNonRetryable(error) || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (finalAttempt) {
        await this.lifecycle.fail(start.analysis.id, toFailure(error));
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

  private async assertSegmentsMatch(analysis: FlightAnalysis): Promise<void> {
    const segmentCount = await this.dataSource.getRepository(AnalysisSegment).count({
      where: { flightAnalysisId: analysis.id },
    });

    if (segmentCount !== analysis.inputSnapshot.calculation.segments.length) {
      throw new AnalysisJobInvalidException('SEGMENT_COUNT_MISMATCH');
    }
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
