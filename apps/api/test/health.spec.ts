import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';

import { DatabaseHealthIndicator } from '@api/modules/health/database-health.indicator';
import { HealthController } from '@api/modules/health/health.controller';
import { HealthService } from '@api/modules/health/health.service';
import type { RedisClientService } from '@api/modules/health/redis-client.service';
import { RedisHealthIndicator } from '@api/modules/health/redis-health.indicator';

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
});
