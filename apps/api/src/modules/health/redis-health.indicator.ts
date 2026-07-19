import { Injectable } from '@nestjs/common';

import type { DependencyHealth } from './health.types';
import { RedisClientService } from './redis-client.service';

@Injectable()
export class RedisHealthIndicator {
  public constructor(private readonly redis: RedisClientService) {}

  public async check(): Promise<DependencyHealth> {
    try {
      await this.redis.ping();

      return { status: 'up' };
    } catch {
      return { status: 'down' };
    }
  }
}
