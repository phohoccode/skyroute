import { describe, expect, it } from 'vitest';

import type { TerrainElevationCollection } from '@api/modules/terrain/terrain-elevation-collection.service';
import { evaluateTerrain } from '@api/modules/terrain/terrain-evaluation';

function collection(
  status: 'FAILED' | 'SUCCESS',
  resolution: number | null,
): TerrainElevationCollection {
  const samples = [
    {
      cumulativeDistanceMeters: 0,
      distanceAlongSegmentMeters: 0,
      effectiveIntervalMeters: 100,
      interpolationFraction: 0,
      latitude: 16,
      longitude: 108,
      occurrenceType: 'HOME' as const,
      requestedIntervalMeters: 100,
      routeOrder: 0,
      sampleKey: 'home',
      segmentIndex: 0,
      segmentType: 'OUTBOUND' as const,
      strategyVersion: 'terrain-sampling-mvp-v1' as const,
    },
    {
      cumulativeDistanceMeters: 100,
      distanceAlongSegmentMeters: 100,
      effectiveIntervalMeters: 100,
      interpolationFraction: 1,
      latitude: 16.001,
      longitude: 108.001,
      occurrenceType: 'WAYPOINT_BOUNDARY' as const,
      requestedIntervalMeters: 100,
      routeOrder: 1,
      sampleKey: 'waypoint',
      segmentIndex: 0,
      segmentType: 'OUTBOUND' as const,
      strategyVersion: 'terrain-sampling-mvp-v1' as const,
    },
  ];
  const elevations = new Map(
    samples.map((sample, index) => [
      `${sample.latitude.toFixed(7)}:${sample.longitude.toFixed(7)}`,
      {
        elevationMeters: status === 'SUCCESS' ? 10 + index * 10 : null,
        fetchedAt: '2030-01-01T00:00:00.000Z',
        provider: 'OPEN_METEO' as const,
        providerCoordinate: null,
        providerVersion: 'fixture',
        quality: { horizontalResolutionMeters: resolution, sourceDataset: 'fixture-dem' },
        requestedLatitude: sample.latitude,
        requestedLongitude: sample.longitude,
        sampleKey: sample.sampleKey,
        status,
        verticalDatum: 'PROVIDER_DEFINED' as const,
      },
    ]),
  );
  return {
    elevations,
    failureCodes: status === 'FAILED' ? ['ELEVATION_PROVIDER_TIMEOUT'] : [],
    providerCapabilities: {
      adapterVersion: 'fixture',
      attributionRequired: false,
      coverageDescription: 'fixture',
      horizontalResolutionMeters: resolution,
      licenseUrl: 'https://example.test/license',
      maxBatchSize: 10,
      providerDisplayName: 'Fixture DEM',
      sourceDataset: 'fixture-dem',
      sourceUrl: 'https://example.test',
      supportsBatch: true,
      timeoutRecommendationMs: 100,
      verticalDatum: 'PROVIDER_DEFINED',
    },
    samples,
  };
}

const config = {
  maxHorizontalResolutionMeters: 50,
  minimumClearanceMeters: 30,
  minimumCoverageRatio: 0.8,
  terrainElevationChangeWarningMeters: 50,
};

describe('terrain evaluation', () => {
  it('does not fabricate clearance when the elevation provider is unavailable', () => {
    const result = evaluateTerrain({
      collection: collection('FAILED', 90),
      config,
      segments: [{ from: { altitudeMeters: 100 }, to: { altitudeMeters: 100 } }],
    });

    expect(result.summary.status).toBe('FAILED');
    expect(result.samples.every((sample) => sample.clearanceMeters === null)).toBe(true);
    expect(result.findings.map((finding) => finding.code)).toEqual(
      expect.arrayContaining(['TERRAIN_COVERAGE_LOW', 'TERRAIN_DATA_UNAVAILABLE']),
    );
  });

  it('keeps relative-home clearance deterministic and warns for low-resolution DEM data', () => {
    const result = evaluateTerrain({
      collection: collection('SUCCESS', 90),
      config,
      segments: [{ from: { altitudeMeters: 100 }, to: { altitudeMeters: 100 } }],
    });

    expect(result.summary.status).toBe('SUCCEEDED');
    expect(result.samples.map((sample) => sample.clearanceMeters)).toEqual([100, 90]);
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'TERRAIN_DATA_LOW_RESOLUTION',
          measuredValue: 90,
          threshold: 50,
        }),
      ]),
    );
  });
});
