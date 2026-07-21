import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { TerrainAnalysis } from '../src/features/flight-plans/api/analysis-api';
import { TerrainResults } from '../src/features/flight-plans/components/terrain-results';

function terrainAnalysis(): TerrainAnalysis {
  return {
    analysisId: '501',
    disclaimerCodes: ['TERRAIN_DEM_LIMITED', 'TERRAIN_NOT_AVIATION_OR_SURVEY_DATA'],
    findings: [
      {
        code: 'TERRAIN_DATA_LOW_RESOLUTION',
        measuredValue: 90,
        message: 'Terrain data resolution is lower than the configured planning threshold.',
        recommendation:
          'Use terrain data with suitable local resolution before relying on this estimate.',
        sampleKey: null,
        severity: 'WARNING',
        threshold: 50,
      },
    ],
    gaps: [{ endDistanceMeters: 200, startDistanceMeters: 100 }],
    outdated: false,
    provider: {
      attribution: {
        licenseUrl: 'https://example.test/license',
        required: true,
        sourceUrl: 'https://example.test',
      },
      coverage: {
        coveredDistanceMeters: 100,
        longestMissingGapMeters: 100,
        missingDistanceMeters: 100,
        ratio: 0.5,
        requestedSampleCount: 3,
        successfulSampleCount: 2,
      },
      freshness: 'FRESH',
      horizontalResolutionMeters: 90,
      name: 'Fixture DEM',
      samplingStrategyVersion: 'terrain-sampling-mvp-v1',
      sourceDataset: 'Fixture DEM',
      state: 'AVAILABLE',
      status: 'PARTIAL',
      verticalDatum: 'PROVIDER_DEFINED',
    },
    routeVersion: 2,
    samples: [
      {
        clearanceMeters: 80,
        cumulativeDistanceMeters: 0,
        latitude: 16,
        longitude: 108,
        occurrenceType: 'HOME',
        plannedAltitudeMeters: 110,
        sampleKey: 'home',
        segmentIndex: 0,
        segmentType: 'OUTBOUND',
        status: 'SUCCESS',
        terrainElevationMeters: 30,
      },
      {
        clearanceMeters: null,
        cumulativeDistanceMeters: 150,
        latitude: 16.01,
        longitude: 108.01,
        occurrenceType: 'SEGMENT_INTERMEDIATE',
        plannedAltitudeMeters: null,
        sampleKey: 'missing',
        segmentIndex: 0,
        segmentType: 'OUTBOUND',
        status: 'FAILED',
        terrainElevationMeters: null,
      },
      {
        clearanceMeters: 70,
        cumulativeDistanceMeters: 300,
        latitude: 16.02,
        longitude: 108.02,
        occurrenceType: 'RETURN_HOME',
        plannedAltitudeMeters: 110,
        sampleKey: 'return',
        segmentIndex: 1,
        segmentType: 'RETURN_HOME',
        status: 'SUCCESS',
        terrainElevationMeters: 40,
      },
    ],
    summary: {
      maximumElevationDeltaMeters: 10,
      maximumTerrainElevationMeters: 40,
      minimumClearanceMeters: 70,
    },
  };
}

describe('TerrainResults', () => {
  it('renders partial coverage, a non-interpolated gap, accessible sample details, and the DEM disclaimer', () => {
    const onSelectSample = vi.fn();
    render(
      <TerrainResults
        analysis={terrainAnalysis()}
        error={false}
        isLoading={false}
        onRetry={vi.fn()}
        onSelectSample={onSelectSample}
        selectedSampleKey={null}
      />,
    );

    expect(screen.getByText(/Terrain coverage is partial/)).toBeInTheDocument();
    expect(screen.getAllByText('Missing elevation data').length).toBeGreaterThan(0);
    expect(screen.getByText(/does not include every obstacle/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Low resolution terrain data: profile detail is limited to the provider resolution.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Focus map sample at 0 metres' }));
    expect(onSelectSample).toHaveBeenCalledWith('home');
  });

  it('does not render a flat profile when terrain data is unavailable', () => {
    render(
      <TerrainResults
        analysis={{
          ...terrainAnalysis(),
          provider: { ...terrainAnalysis().provider, state: 'UNAVAILABLE', status: 'FAILED' },
          samples: [],
        }}
        error={false}
        isLoading={false}
        onRetry={vi.fn()}
        onSelectSample={vi.fn()}
        selectedSampleKey={null}
      />,
    );

    expect(
      screen.getByText(
        'Terrain data is unavailable. No flat or estimated terrain profile is shown.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(
        'Terrain elevation and planned altitude by cumulative route distance',
      ),
    ).not.toBeInTheDocument();
  });
});
