import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import Redis from 'ioredis';

import { healthConfig } from '@api/config/health.config';
import { redisConfig } from '@api/config/redis.config';

import { withHealthCheckTimeout } from './health-timeout';

@Injectable()
export class RedisClientService implements OnModuleDestroy {
  private readonly client: Redis;
  private connectionAttempt: Promise<void> | undefined;

  public constructor(
    @Inject(redisConfig.KEY)
    redis: ConfigType<typeof redisConfig>,
    @Inject(healthConfig.KEY)
    private readonly health: ConfigType<typeof healthConfig>,
  ) {
    this.client = new Redis({
      host: redis.host,
      port: redis.port,
      commandTimeout: health.timeoutMs,
      connectTimeout: health.timeoutMs,
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    this.client.on('error', () => undefined);
  }

  public async ping(): Promise<void> {
    try {
      await withHealthCheckTimeout(this.ensureConnected(), this.health.timeoutMs);
      const response = await withHealthCheckTimeout(this.client.ping(), this.health.timeoutMs);

      if (response !== 'PONG') {
        throw new Error('Redis returned an unexpected health response');
      }
    } catch (error) {
      this.client.disconnect(false);
      throw error;
    }
  }

  public async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'ready') {
      this.client.disconnect(false);
      return;
    }

    try {
      await withHealthCheckTimeout(this.client.quit(), this.health.timeoutMs);
    } catch {
      this.client.disconnect(false);
    }
  }

  private async ensureConnected(): Promise<void> {
    if (this.client.status === 'ready') {
      return;
    }

    this.connectionAttempt ??= this.client.connect().finally(() => {
      this.connectionAttempt = undefined;
    });

    await this.connectionAttempt;
  }
}
