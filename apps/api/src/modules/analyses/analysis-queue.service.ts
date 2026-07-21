import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';

import {
  analysisQueueConfig,
  ANALYSIS_JOB_ATTEMPTS,
  ANALYSIS_JOB_BACKOFF_DELAY_MS,
  ANALYSIS_JOB_NAME,
  ANALYSIS_QUEUE_NAME,
} from '@api/config/analysis-queue.config';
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

@Injectable()
export class AnalysisQueueService implements OnModuleInit, OnModuleDestroy {
  private queue: Queue<AnalysisJobPayload> | undefined;

  public constructor(
    @Inject(redisConfig.KEY)
    private readonly redis: ConfigType<typeof redisConfig>,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: ConfigType<typeof analysisQueueConfig>,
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
    if (analysis.jobId === null) throw new AnalysisQueueUnavailableException();

    try {
      await this.getQueue().add(
        ANALYSIS_JOB_NAME,
        {
          analysisId: analysis.id,
          bypassWeatherCache: options.bypassWeatherCache === true,
          contractVersion: ANALYSIS_JOB_CONTRACT_VERSION,
          correlationId,
          flightPlanId: analysis.flightPlanId,
          inputHash: analysis.inputHash,
          ownerId,
          routeVersion: analysis.routeVersion,
        },
        {
          attempts: ANALYSIS_JOB_ATTEMPTS,
          backoff: { delay: ANALYSIS_JOB_BACKOFF_DELAY_MS, type: 'fixed' },
          jobId: analysis.jobId,
          removeOnComplete: false,
          removeOnFail: false,
        },
      );
    } catch {
      throw new AnalysisQueueUnavailableException();
    }
  }

  public getQueue(): Queue<AnalysisJobPayload> {
    if (this.queue === undefined) throw new AnalysisQueueUnavailableException();

    return this.queue;
  }

  public async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
