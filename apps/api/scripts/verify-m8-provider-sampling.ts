import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ConfigType } from '@nestjs/config';

import type { terrainConfig } from '../src/config/terrain.config';
import { OpenMeteoElevationProvider } from '../src/modules/terrain/open-meteo-elevation.provider';
import { ElevationProviderError } from '../src/modules/terrain/elevation-provider.error';
import { TerrainSamplingService } from '../src/modules/terrain/terrain-sampling.service';

let mode: 'MALFORMED' | 'RATE_LIMITED' | 'SUCCESS' | 'TIMEOUT' = 'SUCCESS';
const server = createServer((request, response) => {
  if (mode === 'TIMEOUT') return;
  if (mode === 'RATE_LIMITED') {
    response.writeHead(429, { 'content-type': 'application/json' });
    response.end('{}');
    return;
  }
  if (mode === 'MALFORMED') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{bad');
    return;
  }
  const latitudes =
    new URL(request.url ?? '/', 'http://fixture').searchParams.get('latitude')?.split(',') ?? [];
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ elevation: latitudes.map((_, index) => (index === 0 ? 0 : -5)) }));
});

async function listen(): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return (server.address() as AddressInfo).port;
}

async function close(): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve)),
  );
}

async function run(): Promise<void> {
  const port = await listen();
  const provider = new OpenMeteoElevationProvider(
    {
      apiBaseUrl: `http://127.0.0.1:${port}/v1/elevation`,
      maxHorizontalResolutionMeters: 100,
      maxSamplePoints: 500,
      minimumClearanceMeters: 30,
      minimumCoverageRatio: 0.8,
      provider: 'OPEN_METEO',
      requestTimeoutMs: 100,
      sampleIntervalMeters: 250,
      terrainElevationChangeWarningMeters: 50,
    } satisfies ConfigType<typeof terrainConfig>,
    fetch,
  );
  const request = {
    points: [
      { latitude: 10, longitude: 106, sampleKey: 'a' },
      { latitude: 11, longitude: 107, sampleKey: 'b' },
    ],
  } as const;
  try {
    const result = await provider.getElevations(request);
    assert.deepEqual(
      result.samples.map((sample) => sample.elevationMeters),
      [0, -5],
    );
    mode = 'RATE_LIMITED';
    await assert.rejects(
      provider.getElevations(request),
      (error: unknown) =>
        error instanceof ElevationProviderError && error.code === 'ELEVATION_PROVIDER_RATE_LIMITED',
    );
    mode = 'MALFORMED';
    await assert.rejects(
      provider.getElevations(request),
      (error: unknown) =>
        error instanceof ElevationProviderError &&
        error.code === 'ELEVATION_PROVIDER_RESPONSE_INVALID',
    );
    mode = 'TIMEOUT';
    await assert.rejects(
      provider.getElevations(request),
      (error: unknown) =>
        error instanceof ElevationProviderError && error.code === 'ELEVATION_PROVIDER_TIMEOUT',
    );
    const samples = new TerrainSamplingService().select(
      {
        id: 'fixture',
        inputSnapshot: {
          route: { routeVersion: 1 },
          calculation: {
            segments: [
              {
                cumulativeDistanceMeters: 1_000,
                distanceMeters: 1_000,
                from: { latitude: 10, longitude: 106, order: 0 },
                index: 0,
                to: { latitude: 10, longitude: 106.01, order: 1 },
                type: 'OUTBOUND',
              },
              {
                cumulativeDistanceMeters: 2_000,
                distanceMeters: 1_000,
                from: { latitude: 10, longitude: 106.01, order: 1 },
                index: 1,
                to: { latitude: 10, longitude: 106, order: 0 },
                type: 'RETURN_HOME',
              },
            ],
          },
        },
      } as never,
      25,
      5,
    );
    assert.equal(samples.samples.length, 5);
    assert.equal(samples.samples.at(-1)?.occurrenceType, 'RETURN_HOME');
  } finally {
    await close();
  }
}

void run()
  .then(() =>
    process.stdout.write('M8 elevation provider and terrain sampling verification passed.\n'),
  )
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
