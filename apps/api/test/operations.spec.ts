import { describe, expect, it, vi } from 'vitest';

import {
  ProviderExecutionService,
  ProviderExecutionTimeoutError,
} from '@api/common/operations/provider-execution.service';
import { jobBackoffStrategy, SKYROUTE_JOB_BACKOFF_TYPE } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import { RuntimeErrorTrackerService } from '@api/common/operations/runtime-error-tracker.service';
import { OperationalAlertService } from '@api/common/operations/operational-alert.service';
import {
  DeadLetterQueueService,
  type DeadLetterPayload,
} from '@api/common/operations/dead-letter-queue.service';
import type { Queue } from 'bullmq';

const policy = {
  baseDelayMs: 1,
  maxAttempts: 3,
  maxDelayMs: 4,
  operation: 'forecast',
  provider: 'TEST_PROVIDER',
  timeoutMs: 20,
  totalBudgetMs: 100,
} as const;

describe('runtime operations', () => {
  it('retries transient provider failures and stops on success', async () => {
    const metrics = new OperationalMetricsService();
    const service = new ProviderExecutionService(metrics);
    let attempts = 0;
    const result = await service.execute(
      policy,
      () => {
        attempts += 1;
        if (attempts < 3) throw new Error('temporary');
        return Promise.resolve('ok');
      },
      () => ({ code: 'PROVIDER_UNAVAILABLE', retryable: true }),
    );

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(metrics.snapshot().find((point) => point.name === 'provider_retries_total')?.count).toBe(
      2,
    );
  });

  it('does not retry a terminal provider failure', async () => {
    const service = new ProviderExecutionService();
    let attempts = 0;
    await expect(
      service.execute(
        policy,
        () => {
          attempts += 1;
          return Promise.reject(new Error('invalid response'));
        },
        () => ({ code: 'PROVIDER_RESPONSE_INVALID', retryable: false }),
      ),
    ).rejects.toThrow('invalid response');
    expect(attempts).toBe(1);
  });

  it('aborts an attempt at its timeout boundary', async () => {
    const service = new ProviderExecutionService();
    await expect(
      service.execute(
        { ...policy, maxAttempts: 1, timeoutMs: 5, totalBudgetMs: 20 },
        (signal) =>
          new Promise<never>((_resolve, reject) => {
            signal.addEventListener(
              'abort',
              () =>
                reject(
                  signal.reason instanceof Error ? signal.reason : new Error('PROVIDER_TIMEOUT'),
                ),
              { once: true },
            );
          }),
        (error) => ({
          code:
            error instanceof ProviderExecutionTimeoutError
              ? 'PROVIDER_TIMEOUT'
              : 'PROVIDER_UNAVAILABLE',
          retryable: true,
        }),
      ),
    ).rejects.toBeInstanceOf(ProviderExecutionTimeoutError);
  });

  it('cancels retry backoff when the caller aborts', async () => {
    const service = new ProviderExecutionService();
    const controller = new AbortController();
    let attempts = 0;
    const execution = service.execute(
      { ...policy, baseDelayMs: 50, maxDelayMs: 50 },
      () => {
        attempts += 1;
        return Promise.reject(new Error('temporary'));
      },
      () => ({ code: 'PROVIDER_UNAVAILABLE', retryable: true }),
      controller.signal,
    );
    setTimeout(() => controller.abort(new Error('CALLER_ABORTED')), 5);

    await expect(execution).rejects.toThrow('CALLER_ABORTED');
    expect(attempts).toBe(1);
  });

  it('uses deterministic bounded exponential jitter for BullMQ jobs', () => {
    const job = { id: 'stable-job', opts: { backoff: { delay: 1_000 } } };
    const first = jobBackoffStrategy(1, SKYROUTE_JOB_BACKOFF_TYPE, undefined, job);
    const second = jobBackoffStrategy(2, SKYROUTE_JOB_BACKOFF_TYPE, undefined, job);

    expect(first).toBe(jobBackoffStrategy(1, SKYROUTE_JOB_BACKOFF_TYPE, undefined, job));
    expect(first).toBeGreaterThanOrEqual(750);
    expect(first).toBeLessThanOrEqual(1_250);
    expect(second).toBeGreaterThanOrEqual(1_500);
    expect(second).toBeLessThanOrEqual(2_500);
  });

  it('rejects high-cardinality or sensitive metric labels', () => {
    const metrics = new OperationalMetricsService();
    metrics.increment('http_requests_total', {
      method: 'GET',
      route: '/flight-plans/:id',
      statusClass: '2xx',
    });
    metrics.increment('http_requests_total', {
      method: 'POST',
      route: '/auth/change-password',
      statusClass: '2xx',
    });
    expect(
      metrics
        .snapshot()
        .some(
          (point) =>
            point.name === 'http_requests_total' && point.labels.route === '/auth/change-password',
        ),
    ).toBe(true);
    expect(() =>
      metrics.increment('http_requests_total', {
        method: 'GET',
        route: '/flight-plans/11111111-1111-4111-8111-111111111111',
        statusClass: '2xx',
      }),
    ).toThrow('unsafe');
    expect(() =>
      metrics.increment('http_requests_total', {
        method: 'POST',
        route: '/auth/change-password?password=do-not-store',
        statusClass: '2xx',
      }),
    ).toThrow('unsafe');
  });

  it('deduplicates error groups and transitions alerts without duplicate rows', () => {
    const errors = new RuntimeErrorTrackerService();
    const first = errors.capture(new Error('secret=do-not-store'), {
      category: 'PROVIDER_EXHAUSTED',
      component: 'OPEN_METEO.forecast',
      errorCode: 'WEATHER_PROVIDER_UNAVAILABLE',
    });
    const second = errors.capture(new Error('different message'), {
      category: 'PROVIDER_EXHAUSTED',
      component: 'OPEN_METEO.forecast',
      errorCode: 'WEATHER_PROVIDER_UNAVAILABLE',
    });
    expect(second.fingerprint).toBe(first.fingerprint);
    expect(second.count).toBe(2);

    const alerts = new OperationalAlertService();
    alerts.open({
      code: 'PROVIDER_OPEN_METEO_OUTAGE',
      component: 'OPEN_METEO',
      runbookKey: 'provider-outage',
      severity: 'WARNING',
      summary: 'Provider unavailable.',
    });
    alerts.open({
      code: 'PROVIDER_OPEN_METEO_OUTAGE',
      component: 'OPEN_METEO',
      runbookKey: 'provider-outage',
      severity: 'WARNING',
      summary: 'Provider unavailable.',
    });
    expect(alerts.list()).toHaveLength(1);
    expect(alerts.list()[0]?.occurrenceCount).toBe(2);
    expect(alerts.resolve('PROVIDER_OPEN_METEO_OUTAGE')?.state).toBe('RESOLVED');
  });

  it('creates a deterministic dead-letter item exactly once', async () => {
    const metrics = new OperationalMetricsService();
    const errors = new RuntimeErrorTrackerService();
    const alerts = new OperationalAlertService();
    const jobs = new Map<string, Readonly<{ data: DeadLetterPayload; id: string }>>();
    const add = vi.fn(
      (_name: string, data: DeadLetterPayload, options: Readonly<{ jobId: string }>) => {
        jobs.set(options.jobId, { data, id: options.jobId });
      },
    );
    const queue = {
      add,
      getJob: (id: string) => Promise.resolve(jobs.get(id)),
      getJobs: () => Promise.resolve([]),
    } as unknown as Queue<DeadLetterPayload>;
    const service = new DeadLetterQueueService(
      { host: 'localhost', port: 6379 },
      { failedRetentionCount: 100, prefix: 'test' } as never,
      metrics,
      errors,
      alerts,
    );
    (service as unknown as { queue: Queue<DeadLetterPayload> }).queue = queue;
    const payload = {
      correlationId: 'request-safe',
      errorCode: 'JOB_FAILED',
      failedAt: '2026-07-23T00:00:00.000Z',
      jobName: 'test-job',
      queue: 'test-queue',
      replayable: true,
      sourceJobId: 'stable-job',
    } as const;

    const first = await service.record(payload);
    const second = await service.record(payload);

    expect(second).toBe(first);
    expect(add).toHaveBeenCalledTimes(1);
    expect(
      metrics.snapshot().find((point) => point.name === 'jobs_dead_lettered_total')?.count,
    ).toBe(1);
    expect(errors.recent()).toHaveLength(1);
    expect(alerts.list()[0]?.occurrenceCount).toBe(1);
  });
});
