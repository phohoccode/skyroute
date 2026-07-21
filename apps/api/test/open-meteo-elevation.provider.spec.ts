import { describe, expect, it } from 'vitest';

import { OpenMeteoElevationProvider } from '@api/modules/terrain/open-meteo-elevation.provider';
import { ElevationProviderError } from '@api/modules/terrain/elevation-provider.error';

function provider(response: () => Promise<Response>): OpenMeteoElevationProvider {
  return new OpenMeteoElevationProvider(
    {
      apiBaseUrl: 'https://elevation.example.test/v1/elevation',
      maxSamplePoints: 500,
      maxHorizontalResolutionMeters: 100,
      minimumClearanceMeters: 30,
      minimumCoverageRatio: 0.8,
      provider: 'OPEN_METEO',
      requestTimeoutMs: 100,
      sampleIntervalMeters: 250,
      terrainElevationChangeWarningMeters: 50,
    },
    async (url) => {
      expect(url.searchParams.get('latitude')).toBe('10,-33');
      expect(url.searchParams.get('longitude')).toBe('106,18');
      return response();
    },
    { now: () => new Date('2030-01-01T00:00:00.000Z') },
  );
}

const request = {
  points: [
    { latitude: 10, longitude: 106, sampleKey: 'home' },
    { latitude: -33, longitude: 18, sampleKey: 'below-sea-level' },
  ],
} as const;

describe('OpenMeteoElevationProvider', () => {
  it('normalizes batch elevations in meters without treating zero or negative values as missing', async () => {
    const result = await provider(() =>
      Promise.resolve(
        new Response(JSON.stringify({ elevation: [0, -12.5] }), {
          headers: { 'content-type': 'application/json' },
        }),
      ),
    ).getElevations(request);

    expect(result.samples).toMatchObject([
      {
        elevationMeters: 0,
        sampleKey: 'home',
        status: 'SUCCESS',
        verticalDatum: 'PROVIDER_DEFINED',
      },
      { elevationMeters: -12.5, sampleKey: 'below-sea-level', status: 'SUCCESS' },
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.samples)).toBe(true);
    expect(Object.isFrozen(result.samples[0] as object)).toBe(true);
  });

  it('preserves no-data as null and validates request limits', async () => {
    const elevationProvider = provider(() =>
      Promise.resolve(
        new Response(JSON.stringify({ elevation: [null, 101] }), {
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    await expect(elevationProvider.getElevations(request)).resolves.toMatchObject({
      samples: [{ status: 'NO_DATA' }, { elevationMeters: 101, status: 'SUCCESS' }],
    });
    await expect(elevationProvider.getElevations({ points: [] })).rejects.toMatchObject({
      code: 'ELEVATION_PROVIDER_REQUEST_INVALID',
    });
    await expect(
      elevationProvider.getElevations({
        points: Array.from({ length: 101 }, (_, index) => ({
          latitude: 0,
          longitude: 0,
          sampleKey: `point-${index}`,
        })),
      }),
    ).rejects.toMatchObject({ code: 'ELEVATION_BATCH_LIMIT_EXCEEDED' });
  });

  it('returns safe typed errors for rate limits, malformed responses, and timeouts', async () => {
    const rateLimited = provider(() =>
      Promise.resolve(
        new Response('{}', {
          headers: { 'content-type': 'application/json', 'retry-after': '5' },
          status: 429,
        }),
      ),
    );
    await expect(rateLimited.getElevations(request)).rejects.toMatchObject({
      code: 'ELEVATION_PROVIDER_RATE_LIMITED',
      retryAfterSeconds: 5,
      retryable: true,
    });
    const malformed = provider(() =>
      Promise.resolve(
        new Response('{not-json', { headers: { 'content-type': 'application/json' } }),
      ),
    );
    await expect(malformed.getElevations(request)).rejects.toMatchObject({
      code: 'ELEVATION_PROVIDER_RESPONSE_INVALID',
    });
    const timeout = provider(
      () =>
        new Promise<Response>((_, reject) =>
          setTimeout(() => reject(new Error('provider-secret')), 200),
        ),
    );
    await expect(timeout.getElevations(request)).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ElevationProviderError);
      expect((error as ElevationProviderError).code).toBe('ELEVATION_PROVIDER_TIMEOUT');
      expect((error as ElevationProviderError).message).not.toContain('provider-secret');
      return true;
    });
  });
});
