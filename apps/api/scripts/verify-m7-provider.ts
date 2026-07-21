import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { OpenMeteoWeatherProvider } from '../src/modules/weather/open-meteo-weather.provider';
import { WeatherProviderError } from '../src/modules/weather/weather-provider.error';

type FixtureMode = 'MALFORMED' | 'RATE_LIMITED' | 'SUCCESS' | 'TIMEOUT';

const now = new Date('2030-01-01T09:30:00.000Z');
let mode: FixtureMode = 'SUCCESS';
let requestedUrl = '';

const server = createServer((request, response) => {
  requestedUrl = request.url ?? '';

  if (mode === 'TIMEOUT') {
    return;
  }
  if (mode === 'RATE_LIMITED') {
    response.writeHead(429, { 'content-type': 'application/json', 'retry-after': '30' });
    response.end(JSON.stringify({ error: true }));
    return;
  }
  if (mode === 'MALFORMED') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{not-json');
    return;
  }

  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(
    JSON.stringify({
      latitude: 10.76,
      longitude: 106.66,
      timezone: 'GMT',
      hourly: {
        time: ['2030-01-01T10:00', '2030-01-01T11:00'],
        temperature_2m: [28, 29],
        apparent_temperature: [30, 31],
        precipitation: [0, 1.5],
        precipitation_probability: [10, 70],
        rain: [0, 1.5],
        snowfall: [0, 0],
        weather_code: [1, 61],
        pressure_msl: [1008, 1009],
        relative_humidity_2m: [85, 75],
        cloud_cover: [20, 80],
        visibility: [10000, 8000],
        wind_speed_10m: [8, 6],
        wind_direction_10m: [90, 180],
        wind_gusts_10m: [12, 9],
      },
    }),
  );
});

function listen(): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
}

function close(): Promise<void> {
  return new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function run(): Promise<void> {
  await listen();
  const port = (server.address() as AddressInfo).port;
  const provider = new OpenMeteoWeatherProvider(
    {
      apiBaseUrl: `http://127.0.0.1:${port}/v1/forecast`,
      cacheTtlSeconds: 900,
      fetchConcurrency: 2,
      lowVisibilityWarningMeters: 1_000,
      maxStaleAgeSeconds: 3_600,
      maxSamplePoints: 6,
      minSampleCoverageRatio: 0.5,
      precipitationWarningMillimeters: 0.1,
      precipitationWarningProbabilityPercent: 60,
      provider: 'OPEN_METEO',
      requestTimeoutMs: 200,
      windWarningRatio: 0.8,
    },
    fetch,
    { now: () => now },
  );
  const request = {
    correlationId: 'm7-provider-verifier',
    location: { latitude: 10.75, longitude: 106.65 },
    targetForecastAt: '2030-01-01T10:30:00.000Z',
  } as const;

  try {
    const snapshot = await provider.fetchForecast(request);
    assert.equal(snapshot.metadata.forecastAt, '2030-01-01T10:00:00.000Z');
    assert.equal(snapshot.conditions.windSpeedMetersPerSecond, 8);
    assert.match(requestedUrl, /timezone=GMT/);
    assert.match(requestedUrl, /wind_speed_unit=ms/);
    assert.doesNotMatch(requestedUrl, /api[_-]?key|token|secret/i);

    mode = 'RATE_LIMITED';
    await assert.rejects(provider.fetchForecast(request), (error: unknown) => {
      assert.ok(error instanceof WeatherProviderError);
      assert.equal(error.code, 'WEATHER_PROVIDER_RATE_LIMITED');
      assert.equal(error.retryAfterSeconds, 30);
      return true;
    });

    mode = 'MALFORMED';
    await assert.rejects(provider.fetchForecast(request), (error: unknown) => {
      assert.ok(error instanceof WeatherProviderError);
      assert.equal(error.code, 'WEATHER_PROVIDER_RESPONSE_INVALID');
      return true;
    });

    mode = 'TIMEOUT';
    await assert.rejects(provider.fetchForecast(request), (error: unknown) => {
      assert.ok(error instanceof WeatherProviderError);
      assert.equal(error.code, 'WEATHER_PROVIDER_TIMEOUT');
      assert.doesNotMatch(error.message, /token|secret|response/i);
      return true;
    });
  } finally {
    await close();
  }
}

void run()
  .then(() => process.stdout.write('M7 weather provider verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
