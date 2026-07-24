import { createHash } from 'node:crypto';

import {
  Inject,
  Injectable,
  Optional,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { DataSource } from 'typeorm';

import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { DeadLetterQueueService } from '@api/common/operations/dead-letter-queue.service';
import { jobBackoffStrategy, withJobTimeout } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import {
  FLIGHT_LOG_PROCESSING_JOB_NAME,
  FLIGHT_LOG_PROCESSING_QUEUE_NAME,
  FLIGHT_LOG_PROCESSING_VERSION,
  flightLogProcessingConfig,
} from '@api/config/flight-log-processing.config';

import { normalizeFlightLogCsv } from './flight-log-csv-normalizer';
import {
  type FlightLogProcessingJobPayload,
  FLIGHT_LOG_NORMALIZATION_VERSION,
} from './flight-log-processing.contract';
import { FlightLogProcessingQueueService } from './flight-log-processing-queue.service';
import { FlightLogProcessingRun } from './entities/flight-log-processing-run.entity';
import { FlightLogSample } from './entities/flight-log-sample.entity';
import {
  FlightLogProcessingStatus,
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogScanStatus,
  FlightLogSourceFileStorageStatus,
  PredictionMetricCode,
  PredictionMetricStatus,
} from './entities/flight-log.enums';
import { FlightLog } from './entities/flight-log.entity';
import { FlightLogSourceFile } from './entities/flight-log-source-file.entity';
import { PredictionMetric } from './entities/prediction-metric.entity';
import {
  FLIGHT_LOG_OBJECT_STORAGE,
  type FlightLogObjectStorage,
} from './storage/flight-log-object-storage';

@Injectable()
export class FlightLogProcessingWorker implements OnModuleInit, OnApplicationShutdown {
  private worker: Worker<FlightLogProcessingJobPayload> | undefined;
  public constructor(
    private readonly dataSource: DataSource,
    private readonly queue: FlightLogProcessingQueueService,
    @Inject(FLIGHT_LOG_OBJECT_STORAGE) private readonly storage: FlightLogObjectStorage,
    @Inject(flightLogProcessingConfig.KEY)
    private readonly config: Readonly<{
      timeoutMs?: number;
      workerConcurrency: number;
      workerEnabled: boolean;
    }>,
    private readonly logger: StructuredLoggerService,
    @Optional() private readonly correlationContext?: CorrelationContextService,
    @Optional() private readonly metrics?: OperationalMetricsService,
    @Optional() private readonly deadLetters?: DeadLetterQueueService,
  ) {}
  public onModuleInit(): void {
    if (!this.config.workerEnabled) return;
    this.worker = new Worker(
      FLIGHT_LOG_PROCESSING_QUEUE_NAME,
      (job) => {
        const execute = () => withJobTimeout(this.process(job), this.config.timeoutMs ?? 120_000);
        return this.correlationContext === undefined
          ? execute()
          : this.correlationContext.run(
              job.data.correlationId ?? `flight-log-processing-job-${job.id ?? 'unknown'}`,
              execute,
            );
      },
      {
        connection: this.queue.getQueue().opts.connection,
        concurrency: this.config.workerConcurrency,
        prefix: this.queue.getQueue().opts.prefix,
        settings: { backoffStrategy: jobBackoffStrategy },
      },
    );
  }
  public async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
  public async process(job: Job<FlightLogProcessingJobPayload>): Promise<void> {
    const startedAt = performance.now();
    try {
      const context = await this.claim(job.data, job.id ?? null);
      if (context === null) {
        this.metrics?.increment('jobs_idempotent_noop_total', {
          jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
          queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          result: 'terminal-state',
        });
        return;
      }
      this.metrics?.increment('jobs_started_total', {
        jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
        queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
        result: 'started',
      });
      this.logger.log(
        'Flight Log processing started',
        {
          correlationId: job.data.correlationId,
          flightLogId: context.log.id,
          jobId: job.id ?? null,
          processingVersion: context.run.processingVersion,
        },
        FlightLogProcessingWorker.name,
      );
      if (context.source.trustedObjectKey === null)
        throw new UnrecoverableError('FLIGHT_LOG_FILE_NOT_TRUSTED');
      const bytes = await this.read(
        context.source.trustedObjectKey,
        Number(context.source.fileSizeBytes),
      );
      if (createHash('sha256').update(bytes).digest('hex') !== context.source.checksum)
        throw new UnrecoverableError('FLIGHT_LOG_SOURCE_CHECKSUM_MISMATCH');
      let normalized: ReturnType<typeof normalizeFlightLogCsv>;
      try {
        normalized = normalizeFlightLogCsv(bytes, Number(context.source.fileSizeBytes));
      } catch {
        throw new UnrecoverableError('FLIGHT_LOG_SOURCE_PARSE_INVALID');
      }
      await this.persist(context.log, context.run, normalized.samples, normalized.validation, job);
      this.metrics?.increment('jobs_completed_total', {
        jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
        queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
        result: 'completed',
      });
      this.metrics?.observe('job_duration_ms', performance.now() - startedAt, {
        jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
        queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
        result: 'completed',
      });
      this.logger.log(
        'Flight Log processing completed',
        {
          correlationId: job.data.correlationId,
          flightLogId: context.log.id,
          jobId: job.id ?? null,
          rowsNormalized: normalized.samples.length,
        },
        FlightLogProcessingWorker.name,
      );
    } catch (error) {
      const invalid = error instanceof UnrecoverableError;
      const finalAttempt = invalid || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      const errorCode =
        error instanceof Error && /^[A-Z][A-Z0-9_]{2,79}$/.test(error.message)
          ? error.message
          : 'FLIGHT_LOG_PROCESSING_FAILED';
      if (finalAttempt) {
        await this.fail(job.data.flightLogId, job.data.expectedRevision, errorCode, invalid);
        await this.deadLetters?.record({
          correlationId: job.data.correlationId,
          errorCode,
          failedAt: new Date().toISOString(),
          jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
          queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          replayable: !invalid,
          sourceJobId: String(job.id ?? job.data.flightLogId),
        });
        this.metrics?.increment('jobs_failed_total', {
          errorCategory: errorCode,
          jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
          queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          result: 'exhausted',
        });
      } else {
        this.metrics?.increment('jobs_retried_total', {
          errorCategory: errorCode,
          jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
          queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          result: 'retry',
        });
      }
      this.logger.error(
        'Flight Log processing failed',
        undefined,
        {
          correlationId: job.data.correlationId,
          flightLogId: job.data.flightLogId,
          jobId: job.id ?? null,
          reason: error instanceof Error ? error.message : 'FLIGHT_LOG_PROCESSING_FAILED',
        },
        FlightLogProcessingWorker.name,
      );
      if (invalid) throw new UnrecoverableError(errorCode);
      throw error;
    }
  }
  private async claim(
    payload: FlightLogProcessingJobPayload,
    jobId: string | null,
  ): Promise<Readonly<{
    log: FlightLog;
    run: FlightLogProcessingRun;
    source: FlightLogSourceFile;
  }> | null> {
    return this.dataSource.transaction(async (manager) => {
      const run = await manager
        .getRepository(FlightLogProcessingRun)
        .createQueryBuilder('run')
        .setLock('pessimistic_write')
        .where(
          'run.flight_log_id = :flightLogId AND run.revision = :revision AND run.processing_version = :version',
          {
            flightLogId: payload.flightLogId,
            revision: payload.expectedRevision,
            version: payload.processingVersion,
          },
        )
        .getOne();
      if (run === null || run.status === FlightLogProcessingStatus.COMPLETED) return null;
      const log = await manager
        .getRepository(FlightLog)
        .findOneByOrFail({ id: payload.flightLogId });
      const source = await manager
        .getRepository(FlightLogSourceFile)
        .findOneByOrFail({ id: payload.sourceFileId, flightLogId: log.id });
      if (
        log.ownerId !== payload.ownerId ||
        log.processingRevision !== payload.expectedRevision ||
        source.csvSchemaVersion !== payload.schemaVersion
      )
        throw new UnrecoverableError('FLIGHT_LOG_PROCESSING_STALE_JOB');
      if (
        source.storageStatus !== FlightLogSourceFileStorageStatus.TRUSTED ||
        (source.scanStatus !== FlightLogScanStatus.CLEAN &&
          source.scanStatus !== FlightLogScanStatus.LEGACY_TRUSTED)
      )
        throw new UnrecoverableError('FLIGHT_LOG_SOURCE_STATUS_INVALID');
      run.status = FlightLogProcessingStatus.PROCESSING;
      run.jobId = jobId;
      run.startedAt = new Date();
      run.failureCode = null;
      await manager.getRepository(FlightLogProcessingRun).save(run);
      return { log, run, source };
    });
  }
  private async read(key: string, expectedSizeBytes: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of await this.storage.getOriginalStream(key)) {
      if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array))
        throw new UnrecoverableError('FLIGHT_LOG_SOURCE_STREAM_INVALID');
      const bytes = Buffer.from(chunk);
      totalBytes += bytes.length;
      if (totalBytes > expectedSizeBytes)
        throw new UnrecoverableError('FLIGHT_LOG_SOURCE_SIZE_MISMATCH');
      chunks.push(bytes);
    }
    if (totalBytes !== expectedSizeBytes)
      throw new UnrecoverableError('FLIGHT_LOG_SOURCE_SIZE_MISMATCH');
    return Buffer.concat(chunks, totalBytes);
  }
  private async persist(
    log: FlightLog,
    run: FlightLogProcessingRun,
    samples: readonly ReturnType<typeof normalizeFlightLogCsv>['samples'][number][],
    validation: Readonly<Record<string, unknown>>,
    job: Job<FlightLogProcessingJobPayload>,
  ): Promise<void> {
    const first = samples.at(0);
    const last = samples.at(-1);
    if (first === undefined || last === undefined)
      throw new UnrecoverableError('FLIGHT_LOG_SAMPLES_MISSING');
    const distance = samples.slice(1).reduce((total, sample, index) => {
      const previous = samples[index];
      if (previous === undefined) throw new UnrecoverableError('FLIGHT_LOG_SAMPLES_MISSING');
      return total + haversineMeters(previous, sample);
    }, 0);
    const consumed = Number(first.batteryPercent) - Number(last.batteryPercent);
    if (consumed < 0) throw new UnrecoverableError('FLIGHT_LOG_BATTERY_SERIES_INVALID');
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(FlightLogSample).insert(
        samples.map((sample) => ({
          ...sample,
          flightLogId: log.id,
          normalizationVersion: FLIGHT_LOG_NORMALIZATION_VERSION,
        })),
      );
      await manager.getRepository(FlightLog).update(log.id, {
        startedAt: first.timestamp,
        endedAt: last.timestamp,
        actualDurationSeconds: String(
          (last.timestamp.getTime() - first.timestamp.getTime()) / 1000,
        ),
        actualDistanceMeters: String(distance),
        actualBatteryStartPercent: first.batteryPercent,
        actualBatteryEndPercent: last.batteryPercent,
        actualBatteryConsumedPercent: String(consumed),
        qualityStatus: FlightLogQualityStatus.INCOMPLETE,
        qualitySource: FlightLogQualitySource.SYSTEM,
        qualityReasonCode: 'AWAITING_USER_CONFIRMATION',
        qualityUpdatedAt: new Date(),
        validationSummary: {
          ...log.validationSummary,
          processing: {
            normalizationVersion: FLIGHT_LOG_NORMALIZATION_VERSION,
            rowsNormalized: samples.length,
            status: 'COMPLETED',
            validation,
            version: FLIGHT_LOG_PROCESSING_VERSION,
          },
        },
      });
      const metrics = buildPredictionMetricRows(
        log,
        distance,
        (last.timestamp.getTime() - first.timestamp.getTime()) / 1000,
        consumed,
        Number(last.batteryPercent),
      );
      await manager
        .getRepository(PredictionMetric)
        .upsert(metrics, ['flightLogId', 'metricCode', 'calculationVersion']);
      run.status = FlightLogProcessingStatus.COMPLETED;
      run.completedAt = new Date();
      run.summary = {
        jobId: job.id ?? null,
        normalizationVersion: FLIGHT_LOG_NORMALIZATION_VERSION,
        processingVersion: FLIGHT_LOG_PROCESSING_VERSION,
        rowsNormalized: samples.length,
        rowsRead: samples.length,
        sourceChecksum: run.sourceChecksum,
        validation,
      };
      await manager.getRepository(FlightLogProcessingRun).save(run);
    });
  }
  private async fail(
    flightLogId: string,
    revision: number,
    reason: string,
    invalid: boolean,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const run = await manager.getRepository(FlightLogProcessingRun).findOne({
        where: { flightLogId, revision, processingVersion: FLIGHT_LOG_PROCESSING_VERSION },
      });
      if (run === null) return;
      run.status = FlightLogProcessingStatus.FAILED;
      run.failureCode = reason.slice(0, 80);
      run.completedAt = new Date();
      await manager.getRepository(FlightLogProcessingRun).save(run);
      await manager.getRepository(FlightLog).update(flightLogId, {
        qualityStatus: invalid ? FlightLogQualityStatus.INVALID : FlightLogQualityStatus.INCOMPLETE,
        qualitySource: FlightLogQualitySource.SYSTEM,
        qualityReasonCode: invalid
          ? 'FLIGHT_LOG_SOURCE_INVALID'
          : 'FLIGHT_LOG_PROCESSING_RETRYABLE_FAILURE',
        qualityUpdatedAt: new Date(),
      });
    });
  }
}
export function haversineMeters(
  left: Readonly<{ latitude: string; longitude: string }>,
  right: Readonly<{ latitude: string; longitude: string }>,
): number {
  const r = Math.PI / 180;
  const a =
    Math.sin(((Number(right.latitude) - Number(left.latitude)) * r) / 2) ** 2 +
    Math.cos(Number(left.latitude) * r) *
      Math.cos(Number(right.latitude) * r) *
      Math.sin(((Number(right.longitude) - Number(left.longitude)) * r) / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
export function buildPredictionMetricRows(
  log: FlightLog,
  distance: number,
  duration: number,
  consumed: number,
  remaining: number,
) {
  const predicted = log.predictionSnapshot;
  const definitions: readonly Readonly<{
    actualValue: number;
    code: PredictionMetricCode;
    predictedValue: string | null | undefined;
    unit: string;
  }>[] = [
    {
      actualValue: distance,
      code: PredictionMetricCode.DISTANCE,
      predictedValue: predicted?.predictedDistanceMeters,
      unit: 'meters',
    },
    {
      actualValue: duration,
      code: PredictionMetricCode.DURATION,
      predictedValue: predicted?.predictedDurationSeconds,
      unit: 'seconds',
    },
    {
      actualValue: consumed,
      code: PredictionMetricCode.BATTERY_CONSUMPTION,
      predictedValue: predicted?.predictedBatteryConsumptionPercent,
      unit: 'percentage_points',
    },
    {
      actualValue: remaining,
      code: PredictionMetricCode.BATTERY_REMAINING,
      predictedValue: predicted?.predictedBatteryRemainingPercent,
      unit: 'percentage_points',
    },
  ];
  return definitions.map((definition) => {
    const predictedValue =
      definition.predictedValue === null || definition.predictedValue === undefined
        ? null
        : Number(definition.predictedValue);
    const available = predictedValue !== null && Number.isFinite(predictedValue);
    const percentage =
      available && definition.actualValue !== 0
        ? (Math.abs(predictedValue - definition.actualValue) / Math.abs(definition.actualValue)) *
          100
        : null;
    return {
      flightLogId: log.id,
      analysisId: log.analysisId,
      metricCode: definition.code,
      predictedValue: available ? String(predictedValue) : null,
      actualValue: String(definition.actualValue),
      absoluteError: available ? String(Math.abs(predictedValue - definition.actualValue)) : null,
      percentageError: percentage === null ? null : String(percentage),
      unit: definition.unit,
      metricStatus: !available
        ? PredictionMetricStatus.UNAVAILABLE
        : percentage === null
          ? PredictionMetricStatus.UNDEFINED_PERCENTAGE
          : PredictionMetricStatus.CALCULATED,
      calculationVersion: FLIGHT_LOG_PROCESSING_VERSION,
      qualityEligible: false,
    };
  });
}
