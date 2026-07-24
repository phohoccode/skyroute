import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Queue } from 'bullmq';

import { DeadLetterQueueService } from '@api/common/operations/dead-letter-queue.service';
import { OperationalAlertService } from '@api/common/operations/operational-alert.service';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { RuntimeErrorTrackerService } from '@api/common/operations/runtime-error-tracker.service';
import { runtimeOperationsConfig } from '@api/config/runtime-operations.config';
import { ANALYSIS_JOB_NAME, ANALYSIS_QUEUE_NAME } from '@api/config/analysis-queue.config';
import {
  FLIGHT_LOG_PROCESSING_JOB_NAME,
  FLIGHT_LOG_PROCESSING_QUEUE_NAME,
} from '@api/config/flight-log-processing.config';
import {
  FLIGHT_LOG_SCAN_JOB_NAME,
  FLIGHT_LOG_SCAN_QUEUE_NAME,
} from '@api/config/flight-log-malware-scan.config';
import { AnalysisQueueService } from '@api/modules/analyses/analysis-queue.service';
import { FlightLogProcessingQueueService } from '@api/modules/flight-logs/flight-log-processing-queue.service';
import { FlightLogScanQueueService } from '@api/modules/flight-logs/security/flight-log-scan-queue.service';
import { HealthService } from '@api/modules/health/health.service';

import { AdminProviderStatusService } from './admin-provider-status.service';

type QueueSnapshot = Readonly<{
  counts: Readonly<{
    active: number;
    completed: number;
    delayed: number;
    failed: number;
    waiting: number;
  }> | null;
  jobName: string;
  name: string;
  status: 'DOWN' | 'UP';
}>;

@Injectable()
export class AdminOperationsService {
  public constructor(
    private readonly health: HealthService,
    private readonly providers: AdminProviderStatusService,
    private readonly analysisQueue: AnalysisQueueService,
    private readonly processingQueue: FlightLogProcessingQueueService,
    private readonly scanQueue: FlightLogScanQueueService,
    private readonly deadLetters: DeadLetterQueueService,
    private readonly metrics: OperationalMetricsService,
    private readonly errors: RuntimeErrorTrackerService,
    private readonly alerts: OperationalAlertService,
    @Inject(runtimeOperationsConfig.KEY)
    private readonly config: ConfigType<typeof runtimeOperationsConfig>,
  ) {}

  public async get(force = false) {
    const [readiness, providers, queues, deadLetters] = await Promise.all([
      this.health.readiness(),
      this.providers.get(force),
      Promise.all([
        this.queueSnapshot(ANALYSIS_QUEUE_NAME, ANALYSIS_JOB_NAME, this.analysisQueue.getQueue()),
        this.queueSnapshot(
          FLIGHT_LOG_PROCESSING_QUEUE_NAME,
          FLIGHT_LOG_PROCESSING_JOB_NAME,
          this.processingQueue.getQueue(),
        ),
        this.queueSnapshot(
          FLIGHT_LOG_SCAN_QUEUE_NAME,
          FLIGHT_LOG_SCAN_JOB_NAME,
          this.scanQueue.getQueue(),
        ),
      ]),
      this.deadLetters.summary(),
    ]);

    return {
      alerts: this.alerts.list(),
      deadLetters,
      errors: this.errors.recent(),
      generatedAt: new Date().toISOString(),
      metrics: this.metrics.snapshot(),
      providers,
      queues,
      readiness,
    } as const;
  }

  private async queueSnapshot(name: string, jobName: string, queue: Queue): Promise<QueueSnapshot> {
    try {
      const values = await queue.getJobCounts(
        'active',
        'completed',
        'delayed',
        'failed',
        'waiting',
      );
      const counts = {
        active: values.active ?? 0,
        completed: values.completed ?? 0,
        delayed: values.delayed ?? 0,
        failed: values.failed ?? 0,
        waiting: values.waiting ?? 0,
      };
      for (const [result, value] of Object.entries(counts)) {
        this.metrics.setGauge('queue_jobs', value, { queue: name, result });
      }
      const backlog = counts.waiting + counts.delayed;
      const alertCode = `QUEUE_BACKLOG_${name}`;
      if (backlog >= this.config.queue.backlogCritical) {
        this.alerts.open({
          code: alertCode,
          component: name,
          runbookKey: 'failed-jobs',
          severity: 'CRITICAL',
          summary: `${name} backlog crossed the critical threshold.`,
        });
      } else if (backlog >= this.config.queue.backlogWarning) {
        this.alerts.open({
          code: alertCode,
          component: name,
          runbookKey: 'failed-jobs',
          severity: 'WARNING',
          summary: `${name} backlog crossed the warning threshold.`,
        });
      } else {
        this.alerts.resolve(alertCode);
      }
      this.alerts.resolve(`QUEUE_DOWN_${name}`);
      return { counts, jobName, name, status: 'UP' };
    } catch (error: unknown) {
      this.errors.capture(error, {
        category: 'QUEUE_STATUS_UNAVAILABLE',
        component: name,
        errorCode: 'QUEUE_STATUS_UNAVAILABLE',
      });
      this.alerts.open({
        code: `QUEUE_DOWN_${name}`,
        component: name,
        runbookKey: 'failed-jobs',
        severity: 'CRITICAL',
        summary: `${name} status cannot be read.`,
      });
      return { counts: null, jobName, name, status: 'DOWN' };
    }
  }
}
