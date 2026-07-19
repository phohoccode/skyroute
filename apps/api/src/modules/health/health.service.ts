import { Injectable } from '@nestjs/common';

import { DatabaseHealthIndicator } from './database-health.indicator';
import type { HealthResponse } from './health.types';
import { RedisHealthIndicator } from './redis-health.indicator';

@Injectable()
export class HealthService {
  public constructor(
    private readonly database: DatabaseHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  public async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([this.database.check(), this.redis.check()]);
    const status = database.status === 'up' && redis.status === 'up' ? 'ok' : 'error';

    return {
      status,
      timestamp: new Date().toISOString(),
      checks: {
        api: { status: 'up' },
        database,
        redis,
      },
    };
  }
}
