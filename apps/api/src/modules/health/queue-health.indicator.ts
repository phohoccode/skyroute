import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';

import { analysisQueueConfig, ANALYSIS_QUEUE_NAME } from '@api/config/analysis-queue.config';
import { redisConfig } from '@api/config/redis.config';
import { createAnalysisQueueConnection } from '@api/modules/analyses/analysis-queue.service';

@Injectable()
export class QueueHealthIndicator implements OnModuleDestroy {
  private readonly queue: Queue;
  private readonly workerEnabled: boolean;

  public constructor(
    @Inject(redisConfig.KEY) redis: ConfigType<typeof redisConfig>,
    @Inject(analysisQueueConfig.KEY) queueConfig: ConfigType<typeof analysisQueueConfig>,
  ) {
    this.workerEnabled = queueConfig.workerEnabled;
    this.queue = new Queue(ANALYSIS_QUEUE_NAME, {
      connection: createAnalysisQueueConnection(redis),
      prefix: queueConfig.prefix,
    });
  }

  public async check(): Promise<
    Readonly<{
      counts?: Readonly<{ active: number; delayed: number; failed: number; waiting: number }>;
      status: 'down' | 'up';
    }>
  > {
    if (!this.workerEnabled) return { status: 'down' };

    try {
      const counts = await this.queue.getJobCounts('active', 'delayed', 'failed', 'waiting');
      return {
        counts: {
          active: counts.active ?? 0,
          delayed: counts.delayed ?? 0,
          failed: counts.failed ?? 0,
          waiting: counts.waiting ?? 0,
        },
        status: 'up',
      };
    } catch {
      return { status: 'down' };
    }
  }

  public async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
