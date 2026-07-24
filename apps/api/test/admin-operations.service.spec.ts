import { describe, expect, it, vi } from 'vitest';

import { OperationalAlertService } from '@api/common/operations/operational-alert.service';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { RuntimeErrorTrackerService } from '@api/common/operations/runtime-error-tracker.service';
import { AdminOperationsService } from '@api/modules/admin/admin-operations.service';
import type { AdminProviderStatusService } from '@api/modules/admin/admin-provider-status.service';
import type { AnalysisQueueService } from '@api/modules/analyses/analysis-queue.service';
import type { DeadLetterQueueService } from '@api/common/operations/dead-letter-queue.service';
import type { FlightLogProcessingQueueService } from '@api/modules/flight-logs/flight-log-processing-queue.service';
import type { FlightLogScanQueueService } from '@api/modules/flight-logs/security/flight-log-scan-queue.service';
import type { HealthService } from '@api/modules/health/health.service';

function queue(waiting = 0) {
  return {
    getJobCounts: vi.fn().mockResolvedValue({
      active: 0,
      completed: 2,
      delayed: 0,
      failed: 0,
      waiting,
    }),
  };
}

describe('AdminOperationsService', () => {
  it('exposes safe metrics, readiness, queue and DLQ summaries', async () => {
    const health = {
      readiness: vi.fn().mockResolvedValue({
        components: [],
        status: 'READY',
        timestamp: '2026-07-23T00:00:00.000Z',
      }),
    } as unknown as HealthService;
    const providers = {
      get: vi.fn().mockResolvedValue({
        components: [],
        generatedAt: '2026-07-23T00:00:00.000Z',
        overallStatus: 'UP',
        policyVersion: 'admin-provider-status-v1',
      }),
    } as unknown as AdminProviderStatusService;
    const analysis = { getQueue: () => queue(11) } as unknown as AnalysisQueueService;
    const processing = {
      getQueue: () => queue(),
    } as unknown as FlightLogProcessingQueueService;
    const scan = { getQueue: () => queue() } as unknown as FlightLogScanQueueService;
    const deadLetters = {
      summary: vi.fn().mockResolvedValue({ count: 0, items: [] }),
    } as unknown as DeadLetterQueueService;
    const metrics = new OperationalMetricsService();
    const alerts = new OperationalAlertService();
    const service = new AdminOperationsService(
      health,
      providers,
      analysis,
      processing,
      scan,
      deadLetters,
      metrics,
      new RuntimeErrorTrackerService(),
      alerts,
      {
        analysisJob: { attempts: 3, backoffMs: 1_000, timeoutMs: 300_000 },
        flightLogProcessingJob: { attempts: 3, backoffMs: 1_000, timeoutMs: 120_000 },
        provider: {
          baseDelayMs: 250,
          maxAttempts: 3,
          maxDelayMs: 2_000,
          totalBudgetMs: 15_000,
        },
        queue: {
          backlogCritical: 20,
          backlogWarning: 10,
          completedRetentionCount: 1_000,
          failedRetentionCount: 1_000,
        },
      },
    );

    const result = await service.get(true);

    expect(result.readiness.status).toBe('READY');
    expect(result.queues).toHaveLength(3);
    expect(result.deadLetters.count).toBe(0);
    expect(
      result.metrics.some(
        (point) =>
          point.name === 'queue_jobs' &&
          point.labels.queue === 'flight-analysis' &&
          point.labels.result === 'waiting',
      ),
    ).toBe(true);
    expect(
      alerts.list().find((alert) => alert.code === 'QUEUE_BACKLOG_flight-analysis'),
    ).toMatchObject({ severity: 'WARNING', state: 'ACTIVE' });
    expect(JSON.stringify(result)).not.toMatch(/password|secret|accessToken|refreshToken/i);
  });
});
