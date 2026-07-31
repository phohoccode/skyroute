import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';

import type { AnalysisQueueService } from '@api/modules/analyses/analysis-queue.service';
import type { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AdminProviderStatusService,
  type AdminProviderComponent,
} from '@api/modules/admin/admin-provider-status.service';
import type { DatabaseHealthIndicator } from '@api/modules/health/database-health.indicator';
import type { RedisHealthIndicator } from '@api/modules/health/redis-health.indicator';

function component(key: string): AdminProviderComponent {
  return {
    key,
    label: key,
    latencyMs: 1,
    lastSuccessfulCheck: '2026-07-22T00:00:00.000Z',
    message: 'Available.',
    status: 'UP',
  };
}

function createService(databaseStatus: 'down' | 'up' = 'up', workerRegistered = true) {
  const databaseCheck = vi.fn().mockResolvedValue({ status: databaseStatus });
  const database = { check: databaseCheck } as unknown as DatabaseHealthIndicator;
  const redis = {
    check: vi.fn().mockResolvedValue({ status: 'up' }),
  } as unknown as RedisHealthIndicator;
  const queue = {
    getWorkerStatus: () => ({ enabled: true, registered: workerRegistered }),
    getQueue: () => ({
      getJobCounts: vi.fn().mockResolvedValue({ active: 0, delayed: 0, failed: 0, waiting: 0 }),
    }),
  } as unknown as AnalysisQueueService;
  const providers = {
    find: vi.fn().mockResolvedValue([]),
  } as unknown as Repository<AnalysisProviderSnapshot>;
  const service = new AdminProviderStatusService(
    database,
    redis,
    queue,
    {} as ConfigService,
    providers,
  );
  vi.spyOn(
    service as unknown as { checkObjectStorage(): Promise<AdminProviderComponent> },
    'checkObjectStorage',
  ).mockResolvedValue(component('OBJECT_STORAGE'));
  return { databaseCheck, service };
}

describe('AdminProviderStatusService', () => {
  it('reports safe component summaries and reuses the short cache', async () => {
    const { databaseCheck, service } = createService();
    const first = await service.get();
    const second = await service.get();

    expect(first.overallStatus).toBe('DEGRADED');
    expect(first.components.map((item) => item.key)).toEqual([
      'API',
      'MYSQL',
      'REDIS',
      'ANALYSIS_QUEUE',
      'OBJECT_STORAGE',
      'MALWARE_SCANNER',
      'ANALYSIS_PROVIDERS',
    ]);
    expect(databaseCheck).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(JSON.stringify(first)).not.toMatch(/password|secret|connectionString|endpoint/i);
  });

  it('fails closed to DOWN when a required dependency is unavailable', async () => {
    const { service } = createService('down');
    const result = await service.get();

    expect(result.overallStatus).toBe('DOWN');
    expect(result.components.find((item) => item.key === 'MYSQL')).toMatchObject({
      message: 'MySQL không khả dụng.',
      status: 'DOWN',
    });
  });

  it('reports the analysis queue as down when the worker is not registered', async () => {
    const { service } = createService('up', false);
    const result = await service.get();

    expect(result.components.find((item) => item.key === 'ANALYSIS_QUEUE')).toMatchObject({
      status: 'DOWN',
    });
    expect(result.overallStatus).toBe('DOWN');
  });
});
