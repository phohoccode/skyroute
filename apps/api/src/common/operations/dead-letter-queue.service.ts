import { createHash } from 'node:crypto';

import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';

import { analysisQueueConfig } from '@api/config/analysis-queue.config';
import { redisConfig } from '@api/config/redis.config';
import { createAnalysisQueueConnection } from '@api/modules/analyses/analysis-queue.service';

import { OperationalAlertService } from './operational-alert.service';
import { OperationalMetricsService } from './operational-metrics.service';
import { RuntimeErrorTrackerService } from './runtime-error-tracker.service';

export const DEAD_LETTER_QUEUE_NAME = 'skyroute-dead-letter';
export type DeadLetterPayload = Readonly<{
  correlationId: string | null;
  errorCode: string;
  failedAt: string;
  jobName: string;
  queue: string;
  replayable: boolean;
  sourceJobId: string;
}>;

@Injectable()
export class DeadLetterQueueService implements OnModuleInit, OnModuleDestroy {
  private queue: Queue<DeadLetterPayload> | undefined;

  public constructor(
    @Inject(redisConfig.KEY) private readonly redis: ConfigType<typeof redisConfig>,
    @Inject(analysisQueueConfig.KEY)
    private readonly queueConfig: ConfigType<typeof analysisQueueConfig>,
    private readonly metrics: OperationalMetricsService,
    private readonly errors: RuntimeErrorTrackerService,
    private readonly alerts: OperationalAlertService,
  ) {}

  public onModuleInit(): void {
    this.queue = new Queue(DEAD_LETTER_QUEUE_NAME, {
      connection: createAnalysisQueueConnection(this.redis),
      prefix: this.queueConfig.prefix,
    });
  }

  public async record(payload: DeadLetterPayload): Promise<string> {
    const id = createHash('sha256').update(`${payload.queue}|${payload.sourceJobId}`).digest('hex');
    const queue = this.getQueue();
    let created = false;
    if ((await queue.getJob(id)) === undefined) {
      await queue.add('dead-letter', payload, {
        jobId: id,
        removeOnComplete: false,
        removeOnFail: false,
      });
      created = true;
      const overflow = await queue.getJobs(
        ['waiting'],
        this.queueConfig.failedRetentionCount,
        -1,
        false,
      );
      await Promise.all(overflow.map((job) => job.remove()));
    }
    if (created) {
      this.metrics.increment('jobs_dead_lettered_total', {
        jobName: payload.jobName,
        queue: payload.queue,
        result: payload.errorCode,
      });
      this.errors.capture(new Error(payload.errorCode), {
        category: 'JOB_DEAD_LETTERED',
        component: `${payload.queue}.${payload.jobName}`,
        correlationId: payload.correlationId,
        errorCode: payload.errorCode,
      });
      this.alerts.open({
        code: `DLQ_${payload.queue}`,
        component: payload.queue,
        runbookKey: 'failed-jobs',
        severity: 'CRITICAL',
        summary: `Jobs in ${payload.queue} exhausted their retry policy.`,
      });
    }
    return id;
  }

  public getQueue(): Queue<DeadLetterPayload> {
    if (this.queue === undefined) throw new Error('Dead-letter queue is unavailable');
    return this.queue;
  }

  public async summary(): Promise<
    Readonly<{
      count: number;
      items: readonly Readonly<{ id: string; payload: DeadLetterPayload }>[];
    }>
  > {
    const jobs = await this.getQueue().getJobs(['waiting', 'delayed'], 0, 99, true);
    return {
      count: await this.getQueue().count(),
      items: jobs.map((job) => ({ id: String(job.id), payload: job.data })),
    };
  }

  public async remove(id: string): Promise<void> {
    const job = await this.getQueue().getJob(id);
    const sourceQueue = job?.data.queue;
    await job?.remove();
    if (sourceQueue !== undefined) {
      const remaining = await this.getQueue().getJobs(['waiting', 'delayed'], 0, 99, true);
      if (!remaining.some((candidate) => candidate.data.queue === sourceQueue)) {
        this.alerts.resolve(`DLQ_${sourceQueue}`);
      }
    }
  }

  public async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
