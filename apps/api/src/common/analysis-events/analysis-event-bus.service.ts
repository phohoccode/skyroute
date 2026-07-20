import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import Redis from 'ioredis';

import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { redisConfig } from '@api/config/redis.config';

import type { PublishedAnalysisEvent } from './analysis-event.contract';

type Listener = (event: PublishedAnalysisEvent) => void;

const channelPrefix = 'skyroute:analysis-events:';

function channelFor(analysisId: string): string {
  return `${channelPrefix}${analysisId}`;
}

@Injectable()
export class AnalysisEventBusService implements OnModuleDestroy {
  private readonly publisher: Redis;
  private readonly subscriber: Redis;
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly connectionAttempts = new Map<Redis, Promise<void>>();

  public constructor(
    @Inject(redisConfig.KEY) redis: ConfigType<typeof redisConfig>,
    private readonly logger: StructuredLoggerService,
  ) {
    const options = {
      host: redis.host,
      port: redis.port,
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    };
    this.publisher = new Redis(options);
    this.subscriber = new Redis(options);
    this.publisher.on('error', () => undefined);
    this.subscriber.on('error', () => undefined);
    this.subscriber.on('message', (channel: string, value: string) => {
      const analysisId = channel.slice(channelPrefix.length);
      if (!channel.startsWith(channelPrefix) || analysisId.length === 0) return;
      const event = this.parse(value);
      if (event === null || event.payload.analysisId !== analysisId) return;
      this.listeners.get(analysisId)?.forEach((listener) => listener(event));
    });
  }

  public async publish(event: PublishedAnalysisEvent): Promise<void> {
    try {
      await this.ensureConnected(this.publisher);
      await this.publisher.publish(channelFor(event.payload.analysisId), JSON.stringify(event));
    } catch (error: unknown) {
      this.logger.warn(
        'Analysis event could not be published',
        {
          analysisId: event.payload.analysisId,
          errorType: error instanceof Error ? error.name : typeof error,
        },
        AnalysisEventBusService.name,
      );
    }
  }

  public async subscribe(analysisId: string, listener: Listener): Promise<() => Promise<void>> {
    const listeners = this.listeners.get(analysisId) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(analysisId, listeners);
    try {
      await this.ensureConnected(this.subscriber);
      await this.subscriber.subscribe(channelFor(analysisId));
    } catch (error) {
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(analysisId);
      throw error;
    }

    return async () => {
      const current = this.listeners.get(analysisId);
      current?.delete(listener);
      if (current !== undefined && current.size === 0) {
        this.listeners.delete(analysisId);
        try {
          await this.subscriber.unsubscribe(channelFor(analysisId));
        } catch {
          // The connection is best-effort only; database reads remain authoritative.
        }
      }
    };
  }

  public onModuleDestroy(): void {
    this.listeners.clear();
    this.publisher.disconnect(false);
    this.subscriber.disconnect(false);
  }

  private async ensureConnected(client: Redis): Promise<void> {
    if (client.status === 'ready') return;
    const attempt =
      this.connectionAttempts.get(client) ??
      client.connect().finally(() => this.connectionAttempts.delete(client));
    this.connectionAttempts.set(client, attempt);
    await attempt;
  }

  private parse(value: string): PublishedAnalysisEvent | null {
    try {
      const event: unknown = JSON.parse(value);
      if (
        typeof event !== 'object' ||
        event === null ||
        !('type' in event) ||
        !('payload' in event) ||
        typeof event.type !== 'string' ||
        typeof event.payload !== 'object' ||
        event.payload === null
      ) {
        return null;
      }
      return event as PublishedAnalysisEvent;
    } catch {
      return null;
    }
  }
}
