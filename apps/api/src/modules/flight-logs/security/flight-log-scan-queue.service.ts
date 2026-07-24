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

import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { SKYROUTE_JOB_BACKOFF_TYPE } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { analysisQueueConfig } from '@api/config/analysis-queue.config';
import {
  FLIGHT_LOG_SCAN_CONTRACT_VERSION,
  FLIGHT_LOG_SCAN_JOB_NAME,
  FLIGHT_LOG_SCAN_QUEUE_NAME,
  flightLogMalwareScanConfig,
} from '@api/config/flight-log-malware-scan.config';
import { redisConfig } from '@api/config/redis.config';
import { createAnalysisQueueConnection } from '@api/modules/analyses/analysis-queue.service';

import { FlightLogScanStatus } from '../entities/flight-log.enums';
import { FlightLogSourceFile } from '../entities/flight-log-source-file.entity';
import {
  flightLogScanJobId,
  objectKeyHash,
  type FlightLogScanJobPayload,
} from './flight-log-scan.contract';

@Injectable()
export class FlightLogScanQueueService implements OnModuleInit, OnModuleDestroy {
  private queue: Queue<FlightLogScanJobPayload> | undefined;

  public constructor(
    private readonly dataSource: DataSource,
    @Inject(redisConfig.KEY) private readonly redis: ConfigType<typeof redisConfig>,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: ConfigType<typeof analysisQueueConfig>,
    @Inject(flightLogMalwareScanConfig.KEY)
    private readonly scanConfig: Readonly<{
      backoffMs: number;
      completedRetentionCount?: number;
      failedRetentionCount?: number;
      maxAttempts: number;
    }>,
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
    @Optional() private readonly metrics?: OperationalMetricsService,
  ) {}

  public async onModuleInit(): Promise<void> {
    this.queue = new Queue(FLIGHT_LOG_SCAN_QUEUE_NAME, {
      connection: createAnalysisQueueConnection(this.redis),
      prefix: this.queueConfig.prefix,
    });
    await this.reconcilePending();
  }

  public async enqueue(
    sourceFileId: string,
    correlationId = this.correlationContext.getCorrelationId() ?? null,
  ): Promise<void> {
    const source = await this.dataSource.transaction(async (manager) => {
      const record = await manager
        .getRepository(FlightLogSourceFile)
        .createQueryBuilder('source')
        .setLock('pessimistic_write')
        .where('source.id = :sourceFileId', { sourceFileId })
        .getOneOrFail();
      if (
        record.scanStatus === FlightLogScanStatus.CLEAN ||
        record.scanStatus === FlightLogScanStatus.LEGACY_TRUSTED ||
        record.scanStatus === FlightLogScanStatus.INFECTED
      )
        return record;
      record.scanStatus = FlightLogScanStatus.SCAN_QUEUED;
      record.scanReasonCode = 'SECURITY_SCAN_QUEUED';
      return manager.getRepository(FlightLogSourceFile).save(record);
    });
    if (source.quarantineObjectKey === null) return;
    const payload: FlightLogScanJobPayload = {
      contractVersion: FLIGHT_LOG_SCAN_CONTRACT_VERSION,
      correlationId,
      expectedObjectKeyHash: objectKeyHash(source.quarantineObjectKey),
      expectedSha256: source.sourceFileSha256,
      flightLogId: source.flightLogId,
      ownerId: source.ownerId,
      sourceFileId: source.id,
    };
    const jobId = flightLogScanJobId(source.id, source.sourceFileSha256);
    const queue = this.getQueue();
    const existing = await queue.getJob(jobId);
    if (existing === undefined || existing === null) {
      await queue.add(FLIGHT_LOG_SCAN_JOB_NAME, payload, {
        attempts: this.scanConfig.maxAttempts,
        backoff: { delay: this.scanConfig.backoffMs, type: SKYROUTE_JOB_BACKOFF_TYPE },
        jobId,
        removeOnComplete: { count: this.scanConfig.completedRetentionCount ?? 1_000 },
        removeOnFail: { count: this.scanConfig.failedRetentionCount ?? 1_000 },
      });
      this.metrics?.increment('jobs_enqueued_total', {
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: 'enqueued',
      });
    } else if (await existing.isFailed()) {
      await existing.retry();
    } else {
      this.metrics?.increment('jobs_idempotent_noop_total', {
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: 'duplicate-job',
      });
    }
  }

  public async reconcilePending(): Promise<number> {
    const sources = await this.dataSource.getRepository(FlightLogSourceFile).find({
      where: [
        { scanStatus: FlightLogScanStatus.QUARANTINED },
        { scanStatus: FlightLogScanStatus.SCAN_QUEUED },
      ],
      take: 500,
    });
    let queued = 0;
    for (const source of sources) {
      try {
        await this.enqueue(source.id, null);
        queued += 1;
      } catch {
        this.logger.warn(
          'Flight Log security-scan reconciliation failed',
          { sourceFileId: source.id },
          FlightLogScanQueueService.name,
        );
      }
    }
    return queued;
  }

  public getQueue(): Queue<FlightLogScanJobPayload> {
    if (this.queue === undefined) throw new Error('Flight Log scan queue is unavailable');
    return this.queue;
  }

  public async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
