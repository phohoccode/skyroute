import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import Redis from 'ioredis';

import { healthConfig } from '@api/config/health.config';
import { redisConfig } from '@api/config/redis.config';

export type RateLimitCounter = Readonly<{
  count: number;
  retryAfterMs: number;
}>;

const consumeScript = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return { count, redis.call('PTTL', KEYS[1]) }
`;

function isCounterResult(value: unknown): value is readonly [number | string, number | string] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    (typeof value[0] === 'number' || typeof value[0] === 'string') &&
    (typeof value[1] === 'number' || typeof value[1] === 'string')
  );
}

@Injectable()
export class AuthRateLimitStore implements OnModuleDestroy {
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

  public async consume(key: string, ttlMs: number): Promise<RateLimitCounter> {
    try {
      await this.ensureConnected();
      const result = await this.client.eval(consumeScript, 1, key, String(ttlMs));

      if (!isCounterResult(result)) {
        throw new Error('Redis rate limit result is invalid');
      }

      const count = Number(result[0]);
      const retryAfterMs = Number(result[1]);

      if (!Number.isInteger(count) || count < 1 || !Number.isFinite(retryAfterMs)) {
        throw new Error('Redis rate limit counter is invalid');
      }

      return { count, retryAfterMs: Math.max(0, retryAfterMs) };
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
      await this.client.quit();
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
