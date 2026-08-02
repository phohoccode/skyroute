import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';

import { DatabaseHealthIndicator } from '@api/modules/health/database-health.indicator';
import { HealthController } from '@api/modules/health/health.controller';
import { HealthService } from '@api/modules/health/health.service';
import type { RedisClientService } from '@api/modules/health/redis-client.service';
import { RedisHealthIndicator } from '@api/modules/health/redis-health.indicator';
import type { MigrationHealthIndicator } from '@api/modules/health/migration-health.indicator';
import type { ObjectStorageHealthIndicator } from '@api/modules/health/object-storage-health.indicator';
import type { QueueHealthIndicator } from '@api/modules/health/queue-health.indicator';
import { OperationalAlertService } from '@api/common/operations/operational-alert.service';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import type { MalwareScannerHealth } from '@api/modules/flight-logs/security/malware-scanner';

const healthConfig = { timeoutMs: 50 };

describe('health checks', () => {
  it('reports the database as up after a successful SELECT 1', async () => {
    const query = vi.fn().mockResolvedValue([{ result: 1 }]);
    const dataSource = { isInitialized: true, query } as unknown as DataSource;
    const indicator = new DatabaseHealthIndicator(dataSource, healthConfig);

    await expect(indicator.check()).resolves.toEqual({ status: 'up' });
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('reports an unavailable database as down', async () => {
    const query = vi.fn().mockRejectedValue(new Error('connection unavailable'));
    const dataSource = { isInitialized: true, query } as unknown as DataSource;
    const indicator = new DatabaseHealthIndicator(dataSource, healthConfig);

    await expect(indicator.check()).resolves.toEqual({ status: 'down' });
  });

  it('reports Redis according to the PING result', async () => {
    const ping = vi.fn().mockResolvedValue(undefined);
    const redis = { ping } as unknown as RedisClientService;
    const indicator = new RedisHealthIndicator(redis);

    await expect(indicator.check()).resolves.toEqual({ status: 'up' });

    ping.mockRejectedValueOnce(new Error('connection unavailable'));

    await expect(indicator.check()).resolves.toEqual({ status: 'down' });
  });

  it('returns ok only when both required dependencies are up', async () => {
    const database = {
      check: vi.fn().mockResolvedValue({ status: 'up' as const }),
    } as unknown as DatabaseHealthIndicator;
    const redis = {
      check: vi.fn().mockResolvedValue({ status: 'up' as const }),
    } as unknown as RedisHealthIndicator;
    const service = new HealthService(database, redis);

    const healthy = await service.check();

    expect(healthy.status).toBe('ok');
    expect(healthy.checks.api.status).toBe('up');
    expect(Number.isNaN(Date.parse(healthy.timestamp))).toBe(false);

    redis.check = vi.fn().mockResolvedValue({ status: 'down' as const });

    await expect(service.check()).resolves.toMatchObject({
      status: 'error',
      checks: { api: { status: 'up' }, database: { status: 'up' }, redis: { status: 'down' } },
    });
  });

  it('sets HTTP 503 without throwing through the global error filter', async () => {
    const health = {
      check: vi.fn().mockResolvedValue({
        status: 'error' as const,
        timestamp: '2026-07-19T00:00:00.000Z',
        checks: {
          api: { status: 'up' as const },
          database: { status: 'down' as const },
          redis: { status: 'up' as const },
        },
      }),
    } as unknown as HealthService;
    const controller = new HealthController(health);
    const response = { statusCode: 200 };

    const result = await controller.check(response);

    expect(response.statusCode).toBe(503);
    expect(result.status).toBe('error');
  });

  it('keeps liveness independent and fails readiness for pending migrations', async () => {
    const database = {
      check: vi.fn().mockResolvedValue({ status: 'up' as const }),
    } as unknown as DatabaseHealthIndicator;
    const redis = {
      check: vi.fn().mockResolvedValue({ status: 'up' as const }),
    } as unknown as RedisHealthIndicator;
    const migrations = {
      check: vi.fn().mockResolvedValue({ pending: true, status: 'down' as const }),
    } as unknown as MigrationHealthIndicator;
    const queue = {
      check: vi.fn().mockResolvedValue({ status: 'up' as const }),
    } as unknown as QueueHealthIndicator;
    const storage = {
      check: vi.fn().mockResolvedValue({ status: 'up' as const }),
    } as unknown as ObjectStorageHealthIndicator;
    const alerts = new OperationalAlertService();
    const service = new HealthService(
      database,
      redis,
      migrations,
      queue,
      storage,
      {
        checkHealth: vi.fn().mockResolvedValue({
          configured: true,
          engineVersion: '1.4.5',
          provider: 'CLAMAV',
          reachable: true,
          ready: true,
          realAntivirus: true,
          reasonCode: 'CLAMAV_READY',
          signatureVersion: '27880',
        }),
        scan: vi.fn(),
        status: () => ({
          configured: true,
          lastFailureAt: null,
          lastSuccessfulScanAt: null,
          provider: 'CLAMAV',
        }),
      },
      alerts,
      new OperationalMetricsService(),
    );

    expect(service.liveness().status).toBe('UP');
    const readiness = await service.readiness();
    expect(readiness.status).toBe('NOT_READY');
    expect(readiness.components.find((item) => item.key === 'MIGRATIONS')).toMatchObject({
      code: 'MIGRATIONS_PENDING',
      status: 'DOWN',
    });
    expect(alerts.list().find((alert) => alert.code === 'READINESS_MIGRATIONS')).toMatchObject({
      runbookKey: 'migration-failure',
      state: 'ACTIVE',
    });
    expect(readiness.components.find((item) => item.key === 'MALWARE_SCANNER')).toMatchObject({
      code: 'CLAMAV_READY',
      status: 'UP',
    });
  });

  it('fails readiness for an unreachable daemon and deterministic test mode', async () => {
    const dependency = { check: vi.fn().mockResolvedValue({ status: 'up' as const }) };
    const optional = { check: vi.fn().mockResolvedValue({ status: 'up' as const }) };
    const checkHealth = vi.fn<() => Promise<MalwareScannerHealth>>().mockResolvedValue({
      configured: true,
      engineVersion: null,
      provider: 'CLAMAV',
      reachable: false,
      ready: false,
      realAntivirus: true,
      reasonCode: 'CLAMAV_UNREACHABLE',
      signatureVersion: null,
    });
    const scanner = {
      checkHealth,
      scan: vi.fn(),
      status: vi.fn(),
    };
    const service = new HealthService(
      dependency as unknown as DatabaseHealthIndicator,
      dependency as unknown as RedisHealthIndicator,
      optional as unknown as MigrationHealthIndicator,
      optional as unknown as QueueHealthIndicator,
      optional as unknown as ObjectStorageHealthIndicator,
      scanner,
    );

    const unavailable = await service.readiness();
    expect(unavailable.status).toBe('NOT_READY');
    expect(unavailable.components.find((item) => item.key === 'MALWARE_SCANNER')).toMatchObject({
      code: 'CLAMAV_UNREACHABLE',
      status: 'DOWN',
    });

    checkHealth.mockResolvedValueOnce({
      configured: true,
      engineVersion: 'deterministic-v1',
      provider: 'DETERMINISTIC_TEST',
      reachable: true,
      ready: true,
      realAntivirus: false,
      reasonCode: 'DETERMINISTIC_TEST_ACTIVE',
      signatureVersion: 'test-signatures',
    });
    const deterministic = await service.readiness();
    expect(deterministic.status).toBe('NOT_READY');
    expect(deterministic.components.find((item) => item.key === 'MALWARE_SCANNER')).toMatchObject({
      code: 'DETERMINISTIC_TEST_ACTIVE',
      status: 'DOWN',
    });
  });
});
