import {
  Inject,
  Injectable,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';

import {
  analysisQueueConfig,
  ANALYSIS_JOB_NAME,
  ANALYSIS_QUEUE_NAME,
} from '@api/config/analysis-queue.config';
import { SKYROUTE_JOB_BACKOFF_TYPE } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { redisConfig } from '@api/config/redis.config';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { AnalysisQueueUnavailableException } from './analysis.exceptions';
import { ANALYSIS_JOB_CONTRACT_VERSION, type AnalysisJobPayload } from './analysis-job.contract';

export function createAnalysisQueueConnection(
  redis: ConfigType<typeof redisConfig>,
): Readonly<{ host: string; maxRetriesPerRequest: null; port: number }> {
  return {
    host: redis.host,
    maxRetriesPerRequest: null,
    port: redis.port,
  };
}

export function analysisJobMatchesPayload(
  actual: AnalysisJobPayload,
  expected: AnalysisJobPayload,
): boolean {
  return (
    actual.analysisId === expected.analysisId &&
    actual.bypassWeatherCache === expected.bypassWeatherCache &&
    actual.contractVersion === expected.contractVersion &&
    actual.flightPlanId === expected.flightPlanId &&
    actual.inputHash === expected.inputHash &&
    actual.ownerId === expected.ownerId &&
    actual.routeVersion === expected.routeVersion
  );
}

@Injectable()
export class AnalysisQueueService implements OnModuleInit, OnModuleDestroy {
  private queue: Queue<AnalysisJobPayload> | undefined;
  private workerRegistered = false;

  public constructor(
    @Inject(redisConfig.KEY)
    private readonly redis: ConfigType<typeof redisConfig>,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: Readonly<{
      attempts?: number;
      backoffMs?: number;
      completedRetentionCount?: number;
      failedRetentionCount?: number;
      prefix: string;
      workerConcurrency: number;
      workerEnabled: boolean;
    }>,
    @Optional() private readonly metrics?: OperationalMetricsService,
  ) {}

  public onModuleInit(): void {
    this.queue = new Queue<AnalysisJobPayload>(ANALYSIS_QUEUE_NAME, {
      connection: createAnalysisQueueConnection(this.redis),
      prefix: this.queueConfig.prefix,
    });
  }

  public async enqueue(
    analysis: FlightAnalysis,
    ownerId: string,
    correlationId: string | null,
    options: Readonly<{ bypassWeatherCache?: boolean }> = {},
  ): Promise<void> {
    if (analysis.jobId === null || !this.workerRegistered) {
      throw new AnalysisQueueUnavailableException();
    }

    const payload: AnalysisJobPayload = {
      analysisId: analysis.id,
      bypassWeatherCache: options.bypassWeatherCache === true,
      contractVersion: ANALYSIS_JOB_CONTRACT_VERSION,
      correlationId,
      flightPlanId: analysis.flightPlanId,
      inputHash: analysis.inputHash,
      ownerId,
      routeVersion: analysis.routeVersion,
    };

    try {
      const job = await this.getQueue().add(ANALYSIS_JOB_NAME, payload, {
        attempts: this.queueConfig.attempts ?? 3,
        backoff: {
          delay: this.queueConfig.backoffMs ?? 1_000,
          type: SKYROUTE_JOB_BACKOFF_TYPE,
        },
        jobId: analysis.jobId,
        removeOnComplete: { count: this.queueConfig.completedRetentionCount ?? 1_000 },
        removeOnFail: { count: this.queueConfig.failedRetentionCount ?? 1_000 },
      });
      if (job.name !== ANALYSIS_JOB_NAME || !analysisJobMatchesPayload(job.data, payload)) {
        throw new AnalysisQueueUnavailableException();
      }
      this.metrics?.increment('jobs_enqueued_total', {
        jobName: ANALYSIS_JOB_NAME,
        queue: ANALYSIS_QUEUE_NAME,
        result: 'enqueued',
      });
    } catch {
      throw new AnalysisQueueUnavailableException();
    }
  }

  public getQueue(): Queue<AnalysisJobPayload> {
    if (this.queue === undefined) throw new AnalysisQueueUnavailableException();

    return this.queue;
  }

  public getWorkerStatus(): Readonly<{ enabled: boolean; registered: boolean }> {
    return { enabled: this.queueConfig.workerEnabled, registered: this.workerRegistered };
  }

  public setWorkerRegistered(registered: boolean): void {
    this.workerRegistered = registered;
  }

  public async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
