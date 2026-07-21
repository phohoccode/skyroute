import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { StructuredLoggerService } from '../src/common/logging/structured-logger.service';
import { environmentFilePaths } from '../src/config/environment';
import {
  OpenMeteoWeatherProvider,
  defaultWeatherClock,
  defaultWeatherFetch,
} from '../src/modules/weather/open-meteo-weather.provider';
import { WeatherCacheService, weatherCacheKey } from '../src/modules/weather/weather-cache.service';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function address(server: Server): AddressInfo {
  const value = server.address();
  if (value === null || typeof value === 'string')
    throw new Error('Expected weather fixture address');
  return value;
}

function hourlyFixturePayload(): string {
  const start = new Date();
  start.setUTCMinutes(0, 0, 0);
  const time = Array.from({ length: 48 }, (_, index) =>
    new Date(start.getTime() + index * 3_600_000).toISOString().slice(0, 16),
  );

  return JSON.stringify({
    hourly: {
      apparent_temperature: time.map(() => 24),
      cloud_cover: time.map(() => 25),
      precipitation: time.map(() => 0),
      precipitation_probability: time.map(() => 0),
      pressure_msl: time.map(() => 1_010),
      rain: time.map(() => 0),
      relative_humidity_2m: time.map(() => 60),
      snowfall: time.map(() => 0),
      temperature_2m: time.map(() => 25),
      time,
      visibility: time.map(() => 10_000),
      weather_code: time.map(() => 0),
      wind_direction_10m: time.map(() => 180),
      wind_gusts_10m: time.map(() => 3),
      wind_speed_10m: time.map(() => 2),
    },
    latitude: 10.7626,
    longitude: 106.6602,
    timezone: 'GMT',
  });
}

async function startFixture(requests: URL[]): Promise<Server> {
  const server = createServer((request, response) => {
    requests.push(new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`));
    if (weatherFixtureUnavailable) {
      response.writeHead(503, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'temporary' }));
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(hourlyFixturePayload());
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

let weatherFixtureUnavailable = false;

async function close(server: Server | undefined): Promise<void> {
  if (server === undefined) return;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function run(): Promise<void> {
  const requests: URL[] = [];
  let fixture: Server | undefined;
  let redis: Redis | undefined;
  let cache: WeatherCacheService | undefined;
  let unavailableCache: WeatherCacheService | undefined;

  try {
    fixture = await startFixture(requests);
    const targetForecastAt = new Date(Date.now() + 60 * 60 * 1_000).toISOString();
    const weather = {
      apiBaseUrl: `http://127.0.0.1:${address(fixture).port}/v1/forecast`,
      cacheTtlSeconds: 1,
      fetchConcurrency: 2,
      lowVisibilityWarningMeters: 1_000,
      maxStaleAgeSeconds: 3_600,
      maxSamplePoints: 6,
      minSampleCoverageRatio: 0.5,
      precipitationWarningMillimeters: 0.1,
      precipitationWarningProbabilityPercent: 60,
      provider: 'OPEN_METEO' as const,
      requestTimeoutMs: 1_000,
      windWarningRatio: 0.8,
    };
    const redisOptions = {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
    };
    const health = { timeoutMs: 1_000 };
    const logger = new StructuredLoggerService(new CorrelationContextService());
    const provider = new OpenMeteoWeatherProvider(
      weather,
      defaultWeatherFetch,
      defaultWeatherClock,
    );
    const request = {
      correlationId: 'm7-sampling-cache-verifier',
      location: { latitude: 10.762612, longitude: 106.660198 },
      targetForecastAt,
    };
    const cacheInput = {
      fetch: () => provider.fetchForecast(request),
      providerName: provider.name,
      providerVersion: 'forecast-api-v1',
      request,
    };
    cache = new WeatherCacheService(redisOptions, health, weather, logger);
    redis = new Redis({ ...redisOptions, lazyConnect: true, maxRetriesPerRequest: 0 });
    await redis.connect();
    const key = weatherCacheKey(provider.name, 'forecast-api-v1', request);
    await redis.del(key);

    const concurrent = await Promise.all([
      cache.getOrFetch(cacheInput),
      cache.getOrFetch(cacheInput),
    ]);
    assert.equal(requests.length, 1);
    assert.ok(concurrent.every((result) => result.cacheHit === false));
    const cached = await cache.getOrFetch(cacheInput);
    assert.equal(cached.cacheHit, true);
    assert.equal(cached.snapshot.metadata.fetchedAt, concurrent[0]?.snapshot.metadata.fetchedAt);
    assert.equal(requests.length, 1);

    await redis.set(key, 'corrupt-cache-entry', 'EX', 1);
    const repaired = await cache.getOrFetch(cacheInput);
    assert.equal(repaired.cacheHit, false);
    assert.equal(requests.length, 2);
    await new Promise<void>((resolve) => setTimeout(resolve, 1_100));
    const refreshed = await cache.getOrFetch(cacheInput);
    assert.equal(refreshed.cacheHit, false);
    assert.equal(requests.length, 3);

    const bypassed = await cache.getOrFetch({ ...cacheInput, bypassFreshCache: true });
    assert.equal(bypassed.cacheHit, false);
    assert.equal(requests.length, 4);
    await new Promise<void>((resolve) => setTimeout(resolve, 1_100));
    weatherFixtureUnavailable = true;
    const stale = await cache.getOrFetch(cacheInput);
    assert.equal(stale.staleFallback, true);
    assert.ok(
      stale.staleAgeSeconds !== null && stale.staleAgeSeconds <= weather.maxStaleAgeSeconds,
    );
    weatherFixtureUnavailable = false;

    unavailableCache = new WeatherCacheService(
      { host: '127.0.0.1', port: 1 },
      health,
      weather,
      logger,
    );
    const fallback = await unavailableCache.getOrFetch(cacheInput);
    assert.equal(fallback.cacheHit, false);
    assert.ok(requests.length >= 6);
    assert.ok(requests.every((url) => url.pathname === '/v1/forecast'));
    assert.ok(requests.every((url) => url.searchParams.get('timezone') === 'GMT'));
  } finally {
    unavailableCache?.onModuleDestroy();
    cache?.onModuleDestroy();
    await redis?.quit();
    await close(fixture);
  }
}

run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'M7 verifier failed'}\n`);
  process.exitCode = 1;
});
