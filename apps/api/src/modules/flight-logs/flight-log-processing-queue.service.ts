import {
  Inject,
  Injectable,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';

import { createAnalysisQueueConnection } from '@api/modules/analyses/analysis-queue.service';
import { analysisQueueConfig } from '@api/config/analysis-queue.config';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { SKYROUTE_JOB_BACKOFF_TYPE } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { redisConfig } from '@api/config/redis.config';
import {
  FLIGHT_LOG_PROCESSING_JOB_NAME,
  FLIGHT_LOG_PROCESSING_QUEUE_NAME,
  FLIGHT_LOG_PROCESSING_VERSION,
  FLIGHT_LOG_PROCESSING_JOB_ATTEMPTS,
  FLIGHT_LOG_PROCESSING_JOB_BACKOFF_DELAY_MS,
  flightLogProcessingConfig,
} from '@api/config/flight-log-processing.config';

import { FlightLogProcessingRun } from './entities/flight-log-processing-run.entity';
import { FlightLogSourceFile } from './entities/flight-log-source-file.entity';
import {
  FlightLogProcessingStatus,
  FlightLogScanStatus,
  FlightLogSourceFileStorageStatus,
} from './entities/flight-log.enums';
import { FlightLog } from './entities/flight-log.entity';
import {
  flightLogProcessingJobId,
  FLIGHT_LOG_PROCESSING_JOB_CONTRACT_VERSION,
  type FlightLogProcessingJobPayload,
} from './flight-log-processing.contract';
import { FlightLogProcessingEnqueueFailedException } from './flight-log.exceptions';

@Injectable()
export class FlightLogProcessingQueueService implements OnModuleInit, OnModuleDestroy {
  private queue: Queue<FlightLogProcessingJobPayload> | undefined;
  public constructor(
    private readonly dataSource: DataSource,
    @Inject(redisConfig.KEY) private readonly redis: ConfigType<typeof redisConfig>,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: Readonly<{
      prefix: string;
      workerConcurrency?: number;
      workerEnabled?: boolean;
    }>,
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
    @Optional()
    @Inject(flightLogProcessingConfig.KEY)
    private readonly processingConfig?: ConfigType<typeof flightLogProcessingConfig>,
    @Optional() private readonly metrics?: OperationalMetricsService,
  ) {}
  public async onModuleInit(): Promise<void> {
    this.queue = new Queue(FLIGHT_LOG_PROCESSING_QUEUE_NAME, {
      connection: createAnalysisQueueConnection(this.redis),
      prefix: this.queueConfig.prefix,
    });
    await this.reconcilePending();
  }
  public async enqueueUploadedLog(
    flightLogId: string,
    correlationId = this.correlationContext.getCorrelationId() ?? null,
  ): Promise<void> {
    const result = await this.dataSource.transaction(async (manager) => {
      const log = await manager.getRepository(FlightLog).findOneByOrFail({ id: flightLogId });
      const source = await manager.getRepository(FlightLogSourceFile).findOneByOrFail({
        flightLogId,
        storageStatus: FlightLogSourceFileStorageStatus.TRUSTED,
      });
      if (
        source.scanStatus !== FlightLogScanStatus.CLEAN &&
        source.scanStatus !== FlightLogScanStatus.LEGACY_TRUSTED
      )
        throw new FlightLogProcessingEnqueueFailedException();
      const revision = log.processingRevision;
      const jobId = flightLogProcessingJobId(log.id, revision);
      let run = await manager.getRepository(FlightLogProcessingRun).findOne({
        where: {
          flightLogId: log.id,
          revision,
          processingVersion: FLIGHT_LOG_PROCESSING_VERSION,
        },
      });
      if (run === null)
        run = await manager.getRepository(FlightLogProcessingRun).save(
          manager.getRepository(FlightLogProcessingRun).create({
            flightLogId: log.id,
            revision,
            processingVersion: FLIGHT_LOG_PROCESSING_VERSION,
            status: FlightLogProcessingStatus.VALIDATED,
            jobId,
            sourceFileId: source.id,
            sourceChecksum: source.checksum,
            summary: { version: FLIGHT_LOG_PROCESSING_VERSION },
            failureCode: null,
            startedAt: null,
            completedAt: null,
          }),
        );
      return {
        completed: run.status === FlightLogProcessingStatus.COMPLETED,
        log,
        run,
        source,
      };
    });
    if (result.completed) return;
    const payload: FlightLogProcessingJobPayload = {
      contractVersion: FLIGHT_LOG_PROCESSING_JOB_CONTRACT_VERSION,
      correlationId,
      expectedRevision: result.run.revision,
      flightLogId,
      ownerId: result.log.ownerId,
      processingVersion: FLIGHT_LOG_PROCESSING_VERSION,
      schemaVersion: result.source.csvSchemaVersion,
      sourceFileId: result.source.id,
    };
    try {
      const queue = this.getQueue();
      const existingJob = await queue.getJob(result.run.jobId!);
      if (existingJob === undefined || existingJob === null) {
        await queue.add(FLIGHT_LOG_PROCESSING_JOB_NAME, payload, {
          attempts: this.processingConfig?.attempts ?? FLIGHT_LOG_PROCESSING_JOB_ATTEMPTS,
          backoff: {
            delay: this.processingConfig?.backoffMs ?? FLIGHT_LOG_PROCESSING_JOB_BACKOFF_DELAY_MS,
            type: SKYROUTE_JOB_BACKOFF_TYPE,
          },
          jobId: result.run.jobId!,
          removeOnComplete: {
            count: this.processingConfig?.completedRetentionCount ?? 1_000,
          },
          removeOnFail: { count: this.processingConfig?.failedRetentionCount ?? 1_000 },
        });
        this.metrics?.increment('jobs_enqueued_total', {
          jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
          queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          result: 'enqueued',
        });
      } else if (await existingJob.isFailed()) {
        await existingJob.retry();
      } else {
        this.metrics?.increment('jobs_idempotent_noop_total', {
          jobName: FLIGHT_LOG_PROCESSING_JOB_NAME,
          queue: FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          result: 'duplicate-job',
        });
      }
      await this.dataSource
        .getRepository(FlightLogProcessingRun)
        .update(result.run.id, { status: FlightLogProcessingStatus.QUEUED });
    } catch {
      await this.dataSource.getRepository(FlightLogProcessingRun).update(result.run.id, {
        status: FlightLogProcessingStatus.ENQUEUE_FAILED,
        failureCode: 'FLIGHT_LOG_ENQUEUE_FAILED',
      });
      throw new FlightLogProcessingEnqueueFailedException();
    }
  }
  public async reconcilePending(): Promise<number> {
    const runs = await this.dataSource.getRepository(FlightLogProcessingRun).find({
      where: [
        { status: FlightLogProcessingStatus.VALIDATED },
        { status: FlightLogProcessingStatus.ENQUEUE_FAILED },
      ],
    });
    let queued = 0;
    for (const run of runs) {
      try {
        await this.enqueueUploadedLog(run.flightLogId, null);
        queued += 1;
      } catch {
        this.logger.warn(
          'Flight Log processing reconciliation failed',
          { flightLogId: run.flightLogId, processingRunId: run.id },
          FlightLogProcessingQueueService.name,
        );
      }
    }
    return queued;
  }
  public getQueue(): Queue<FlightLogProcessingJobPayload> {
    if (this.queue === undefined) throw new Error('Flight Log processing queue is unavailable');
    return this.queue;
  }
  public async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
