import { describe, expect, it } from 'vitest';

import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import {
  TerrainSamplingService,
  interpolateGeodesic,
} from '@api/modules/terrain/terrain-sampling.service';
import { TerrainElevationCollectionService } from '@api/modules/terrain/terrain-elevation-collection.service';
import type { ElevationProvider } from '@api/modules/terrain/elevation-provider.contract';

function analysis(): FlightAnalysis {
  return {
    id: 'terrain-analysis',
    inputSnapshot: {
      route: { routeVersion: 4 },
      calculation: {
        segments: [
          {
            cumulativeDistanceMeters: 1_000,
            distanceMeters: 1_000,
            from: { latitude: 10, longitude: 106, order: 0 },
            index: 0,
            to: { latitude: 10, longitude: 106.009, order: 1 },
            type: 'OUTBOUND',
          },
          {
            cumulativeDistanceMeters: 2_000,
            distanceMeters: 1_000,
            from: { latitude: 10, longitude: 106.009, order: 1 },
            index: 1,
            to: { latitude: 10, longitude: 106, order: 0 },
            type: 'RETURN_HOME',
          },
        ],
      },
    },
  } as unknown as FlightAnalysis;
}

describe('TerrainSamplingService', () => {
  it('covers outbound and return-to-home with stable identities and monotonic cumulative distance', () => {
    const service = new TerrainSamplingService();
    const first = service.select(analysis(), 250, 50);
    const second = service.select(analysis(), 250, 50);
    expect(first.samples[0]).toMatchObject({ cumulativeDistanceMeters: 0, occurrenceType: 'HOME' });
    expect(first.samples.at(-1)).toMatchObject({
      occurrenceType: 'RETURN_HOME',
      segmentType: 'RETURN_HOME',
    });
    expect(first.samples.map((sample) => sample.sampleKey)).toEqual(
      second.samples.map((sample) => sample.sampleKey),
    );
    expect(
      first.samples.every(
        (sample, index) =>
          index === 0 ||
          sample.cumulativeDistanceMeters >=
            (first.samples[index - 1]?.cumulativeDistanceMeters ?? 0),
      ),
    ).toBe(true);
    expect(first.samples.at(-1)?.cumulativeDistanceMeters).toBeCloseTo(2_000, -1);
  });

  it('adapts interval without truncating route coverage', () => {
    const result = new TerrainSamplingService().select(analysis(), 25, 5);
    expect(result.effectiveIntervalMeters).toBeGreaterThan(25);
    expect(result.samples).toHaveLength(5);
    expect(result.samples.at(-1)?.occurrenceType).toBe('RETURN_HOME');
  });

  it('interpolates safely across the antimeridian and near poles', () => {
    const antimeridian = interpolateGeodesic(
      { latitude: 0, longitude: 179 },
      { latitude: 0, longitude: -179 },
      0.5,
    );
    expect(Math.abs(antimeridian.longitude)).toBeGreaterThan(170);
    const nearPole = interpolateGeodesic(
      { latitude: 89, longitude: 0 },
      { latitude: 89, longitude: 90 },
      0.5,
    );
    expect(Number.isFinite(nearPole.latitude)).toBe(true);
    expect(Number.isFinite(nearPole.longitude)).toBe(true);
  });

  it('deduplicates provider coordinates and partitions deterministic batches', async () => {
    const requests: string[][][] = [];
    const provider: ElevationProvider = {
      capabilities: {
        adapterVersion: 'fixture',
        attributionRequired: false,
        coverageDescription: 'fixture',
        horizontalResolutionMeters: null,
        licenseUrl: 'https://example.test/license',
        maxBatchSize: 2,
        providerDisplayName: 'Fixture',
        sourceDataset: null,
        sourceUrl: 'https://example.test',
        supportsBatch: true,
        timeoutRecommendationMs: 100,
        verticalDatum: 'UNKNOWN',
      },
      name: 'OPEN_METEO',
      getElevations: ({ points }) => {
        requests.push(
          points.map((point) => [point.latitude.toFixed(7), point.longitude.toFixed(7)]),
        );
        return Promise.resolve({
          samples: points.map((point) => ({
            elevationMeters: 0,
            fetchedAt: '2030-01-01T00:00:00.000Z',
            provider: 'OPEN_METEO',
            providerCoordinate: null,
            providerVersion: 'fixture',
            quality: { horizontalResolutionMeters: null, sourceDataset: null },
            requestedLatitude: point.latitude,
            requestedLongitude: point.longitude,
            sampleKey: point.sampleKey,
            status: 'SUCCESS',
            verticalDatum: 'UNKNOWN',
          })),
        });
      },
    };
    const service = new TerrainElevationCollectionService(new TerrainSamplingService(), provider, {
      apiBaseUrl: 'https://example.test',
      maxSamplePoints: 50,
      maxHorizontalResolutionMeters: 100,
      minimumClearanceMeters: 30,
      minimumCoverageRatio: 0.8,
      provider: 'OPEN_METEO',
      requestTimeoutMs: 100,
      sampleIntervalMeters: 250,
      terrainElevationChangeWarningMeters: 50,
    });
    const result = await service.collect(analysis());
    const requestedLocations = requests.flat().map((point) => point.join(':'));
    expect(requests.every((batch) => batch.length <= 2)).toBe(true);
    expect(new Set(requestedLocations).size).toBe(requestedLocations.length);
    expect(result.elevations.size).toBe(requestedLocations.length);
    expect(
      result.samples.filter((sample) => sample.latitude === 10 && sample.longitude === 106),
    ).toHaveLength(2);
  });
});
