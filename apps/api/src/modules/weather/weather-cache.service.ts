import { Inject, Injectable, Optional, type OnModuleDestroy } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import Redis from 'ioredis';

import { healthConfig } from '@api/config/health.config';
import { redisConfig } from '@api/config/redis.config';
import { weatherConfig } from '@api/config/weather.config';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';

import type {
  NormalizedWeatherSnapshot,
  WeatherProviderRequest,
} from './weather-provider.contract';
import { freezeWeatherSnapshot } from './weather-provider.contract';

const cacheSchemaVersion = 'm7-weather-cache-v1';
const coordinatePrecision = 4;
type CachedWeather = Readonly<{
  cachedAt: string;
  snapshot: NormalizedWeatherSnapshot;
  version: typeof cacheSchemaVersion;
}>;
export type WeatherCacheResult = Readonly<{
  cacheHit: boolean;
  cacheReadAt: string;
  cacheKeyVersion: typeof cacheSchemaVersion;
  snapshot: NormalizedWeatherSnapshot;
  staleAgeSeconds: number | null;
  staleFallback: boolean;
}>;

function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(new Date(value).getTime());
}

function validCoordinate(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
  );
}

function validNumber(value: unknown, minimum: number, maximum: number): boolean {
  return (
    value === null ||
    (typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum)
  );
}

export function weatherCacheKey(
  provider: string,
  version: string,
  request: WeatherProviderRequest,
): string {
  const target = new Date(request.targetForecastAt);
  if (!Number.isFinite(target.getTime())) throw new Error('WEATHER_CACHE_KEY_INVALID');
  target.setUTCMinutes(0, 0, 0);
  return [
    'weather',
    cacheSchemaVersion,
    provider,
    version,
    request.location.latitude.toFixed(coordinatePrecision),
    request.location.longitude.toFixed(coordinatePrecision),
    target.toISOString(),
  ].join(':');
}

function staleWeatherCacheKey(key: string): string {
  return `${key}:stale`;
}

function validCachedWeather(value: unknown, providerName: string): value is CachedWeather {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Readonly<Record<string, unknown>>;
  const snapshot = record.snapshot as Readonly<Record<string, unknown>> | null;
  const metadata = snapshot?.metadata as Readonly<Record<string, unknown>> | null;
  const conditions = snapshot?.conditions as Readonly<Record<string, unknown>> | null;
  return (
    record.version === cacheSchemaVersion &&
    validTimestamp(record.cachedAt) &&
    snapshot !== null &&
    metadata !== null &&
    conditions !== null &&
    metadata.provider === providerName &&
    typeof metadata.providerVersion === 'string' &&
    validTimestamp(metadata.targetForecastAt) &&
    validTimestamp(metadata.forecastAt) &&
    validTimestamp(metadata.fetchedAt) &&
    validTimestamp(metadata.expiresAt) &&
    validCoordinate(
      (metadata.requestedLocation as Readonly<Record<string, unknown>> | undefined)?.latitude,
      -90,
      90,
    ) &&
    validCoordinate(
      (metadata.requestedLocation as Readonly<Record<string, unknown>> | undefined)?.longitude,
      -180,
      180,
    ) &&
    validCoordinate(
      (metadata.representativeLocation as Readonly<Record<string, unknown>> | undefined)?.latitude,
      -90,
      90,
    ) &&
    validCoordinate(
      (metadata.representativeLocation as Readonly<Record<string, unknown>> | undefined)?.longitude,
      -180,
      180,
    ) &&
    validNumber(conditions.windSpeedMetersPerSecond, 0, 200) &&
    validNumber(conditions.windGustMetersPerSecond, 0, 250) &&
    validNumber(conditions.windDirectionDegrees, 0, 360) &&
    validNumber(conditions.precipitationAmountMillimeters, 0, 2_000) &&
    validNumber(conditions.precipitationProbabilityPercent, 0, 100) &&
    validNumber(conditions.temperatureCelsius, -100, 100) &&
    validNumber(conditions.visibilityMeters, 0, 100_000)
  );
}

@Injectable()
export class WeatherCacheService implements OnModuleDestroy {
  private readonly client: Redis;
  private readonly inFlight = new Map<string, Promise<WeatherCacheResult>>();
  private connection: Promise<void> | undefined;

  public constructor(
    @Inject(redisConfig.KEY) redis: ConfigType<typeof redisConfig>,
    @Inject(healthConfig.KEY) health: ConfigType<typeof healthConfig>,
    @Inject(weatherConfig.KEY) private readonly config: ConfigType<typeof weatherConfig>,
    private readonly logger: StructuredLoggerService,
    @Optional() private readonly metrics?: OperationalMetricsService,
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

  public async getOrFetch(
    input: Readonly<{
      providerName: string;
      providerVersion: string;
      request: WeatherProviderRequest;
      fetch: () => Promise<NormalizedWeatherSnapshot>;
      bypassFreshCache?: boolean;
    }>,
  ): Promise<WeatherCacheResult> {
    const key = weatherCacheKey(input.providerName, input.providerVersion, input.request);
    const existing = this.inFlight.get(key);
    if (existing !== undefined) return existing;
    const pending = this.readOrFetch(key, input).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, pending);
    return pending;
  }

  public onModuleDestroy(): void {
    this.client.disconnect(false);
  }

  private async readOrFetch(
    key: string,
    input: Readonly<{
      providerName: string;
      request: WeatherProviderRequest;
      fetch: () => Promise<NormalizedWeatherSnapshot>;
      bypassFreshCache?: boolean;
    }>,
  ): Promise<WeatherCacheResult> {
    const cacheReadAt = new Date().toISOString();
    try {
      await this.ensureConnected();
      const raw = input.bypassFreshCache ? null : await this.client.get(key);
      if (raw !== null) {
        try {
          const value: unknown = JSON.parse(raw);
          if (validCachedWeather(value, input.providerName)) {
            this.metrics?.increment('cache_operations_total', {
              cacheDomain: 'weather',
              operation: 'read',
              result: 'hit',
            });
            return {
              cacheHit: true,
              cacheReadAt,
              cacheKeyVersion: cacheSchemaVersion,
              snapshot: freezeWeatherSnapshot(value.snapshot),
              staleAgeSeconds: null,
              staleFallback: false,
            };
          }
        } catch {
          /* corrupt cache is a safe miss */
        }
        await this.client.del(key).catch(() => undefined);
      }
    } catch {
      /* cache is optional; provider fetch remains available */
      this.logger.warn('Weather cache unavailable; continuing without cache.', {
        operation: 'read',
      });
      this.metrics?.increment('cache_operations_total', {
        cacheDomain: 'weather',
        operation: 'read',
        result: 'error',
      });
    }
    this.metrics?.increment('cache_operations_total', {
      cacheDomain: 'weather',
      operation: 'read',
      result: 'miss',
    });
    let snapshot: NormalizedWeatherSnapshot;
    try {
      snapshot = await input.fetch();
    } catch (error: unknown) {
      const stale = await this.readStale(key, input.providerName, cacheReadAt);
      if (stale !== null) return stale;
      throw error;
    }
    const expiresAt = new Date(
      new Date(snapshot.metadata.fetchedAt).getTime() + this.config.cacheTtlSeconds * 1_000,
    ).toISOString();
    const cached = freezeWeatherSnapshot({
      ...snapshot,
      metadata: { ...snapshot.metadata, expiresAt },
    });
    try {
      await this.ensureConnected();
      await this.client.set(
        key,
        JSON.stringify({
          cachedAt: cacheReadAt,
          snapshot: cached,
          version: cacheSchemaVersion,
        } satisfies CachedWeather),
        'EX',
        this.config.cacheTtlSeconds,
      );
      await this.client.set(
        staleWeatherCacheKey(key),
        JSON.stringify({
          cachedAt: cacheReadAt,
          snapshot: cached,
          version: cacheSchemaVersion,
        } satisfies CachedWeather),
        'EX',
        this.config.cacheTtlSeconds + this.config.maxStaleAgeSeconds,
      );
      this.metrics?.increment('cache_operations_total', {
        cacheDomain: 'weather',
        operation: 'write',
        result: 'success',
      });
    } catch {
      /* cache outage must not block weather */
      this.logger.warn('Weather cache unavailable; weather snapshot was not cached.', {
        operation: 'write',
      });
      this.metrics?.increment('cache_operations_total', {
        cacheDomain: 'weather',
        operation: 'write',
        result: 'error',
      });
    }
    return {
      cacheHit: false,
      cacheReadAt,
      cacheKeyVersion: cacheSchemaVersion,
      snapshot: cached,
      staleAgeSeconds: null,
      staleFallback: false,
    };
  }

  private async readStale(
    key: string,
    providerName: string,
    cacheReadAt: string,
  ): Promise<WeatherCacheResult | null> {
    try {
      await this.ensureConnected();
      const raw = await this.client.get(staleWeatherCacheKey(key));
      if (raw === null) return null;
      const value: unknown = JSON.parse(raw);
      if (!validCachedWeather(value, providerName)) return null;
      const expiresAt = new Date(value.snapshot.metadata.expiresAt ?? '').getTime();
      const staleAgeSeconds = Math.max(0, Math.floor((Date.now() - expiresAt) / 1_000));
      if (!Number.isFinite(expiresAt) || staleAgeSeconds > this.config.maxStaleAgeSeconds) {
        return null;
      }
      this.metrics?.increment('cache_operations_total', {
        cacheDomain: 'weather',
        operation: 'stale-read',
        result: 'hit',
      });
      return {
        cacheHit: true,
        cacheReadAt,
        cacheKeyVersion: cacheSchemaVersion,
        snapshot: freezeWeatherSnapshot(value.snapshot),
        staleAgeSeconds,
        staleFallback: true,
      };
    } catch {
      this.logger.warn('Weather stale-cache lookup unavailable.', { operation: 'stale-read' });
      this.metrics?.increment('cache_operations_total', {
        cacheDomain: 'weather',
        operation: 'stale-read',
        result: 'error',
      });
      return null;
    }
  }

  private async ensureConnected(): Promise<void> {
    if (this.client.status === 'ready') return;
    this.connection ??= this.client.connect().finally(() => {
      this.connection = undefined;
    });
    await this.connection;
  }
}
