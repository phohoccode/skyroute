import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RestrictedZoneResults } from '@web/features/flight-plans/components/restricted-zone-results';
import type { RestrictedZoneAnalysis } from '@web/features/flight-plans/api/analysis-api';

const analysis: RestrictedZoneAnalysis = {
  analysisId: '1',
  provider: { freshness: 'FRESH', state: 'AVAILABLE' },
  scheduledAt: '2030-01-01T00:00:00.000Z',
  zones: [
    {
      affectedSegmentIndexes: [0],
      dataQuality: 'DEMO',
      description: null,
      findings: [
        {
          code: 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED',
          distanceMeters: 0,
          isBlocker: true,
          key: 'finding-1',
          location: null,
          recommendation: 'Reroute.',
          relationship: 'INTERSECTION',
          segment: {
            fromWaypointOrder: 0,
            fromWaypointType: 'HOME',
            index: 0,
            isReturnHome: false,
            toWaypointOrder: 1,
            toWaypointType: 'WAYPOINT',
          },
          severity: 'CRITICAL',
        },
      ],
      freshness: {
        fetchedAt: '2030-01-01T00:00:00.000Z',
        importedAt: '2030-01-01T00:00:00.000Z',
        sourceIssuedAt: null,
      },
      geometry: {
        coordinates: [
          [
            [
              [106, 10],
              [107, 10],
              [107, 11],
              [106, 10],
            ],
          ],
        ],
        type: 'MultiPolygon',
      },
      id: 'zone-1',
      name: 'Demo restricted zone',
      severity: 'CRITICAL',
      source: { name: 'SkyRoute Demo', reference: 'DEMO_DATA:m6', version: 1, zoneId: '1' },
      type: 'PROHIBITED',
      validity: { from: '2029-01-01T00:00:00.000Z', until: null },
    },
  ],
};

describe('RestrictedZoneResults', () => {
  it('uses an accessible finding control to synchronize a blocker with the map', () => {
    const onSelect = vi.fn();
    render(
      <RestrictedZoneResults
        analysis={analysis}
        error={false}
        isLoading={false}
        isOutdated={false}
        isRouteDirty={false}
        onRetry={vi.fn()}
        onSelect={onSelect}
        selectedFindingKey={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Giao cắt lộ trình bị chặn/i }));
    expect(onSelect).toHaveBeenCalledWith('zone-1', 'finding-1');
  });

  it('offers retry for unavailable details and does not claim an empty route is safe', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <RestrictedZoneResults
        analysis={undefined}
        error
        isLoading={false}
        isOutdated={false}
        isRouteDirty={false}
        onRetry={onRetry}
        onSelect={vi.fn()}
        selectedFindingKey={null}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại chi tiết khu vực' }));
    expect(onRetry).toHaveBeenCalledOnce();

    rerender(
      <RestrictedZoneResults
        analysis={{ ...analysis, zones: [] }}
        error={false}
        isLoading={false}
        isOutdated={false}
        isRouteDirty={false}
        onRetry={onRetry}
        onSelect={vi.fn()}
        selectedFindingKey={null}
      />,
    );
    expect(screen.getByText(/kiểm tra yêu cầu địa phương hiện hành/i)).toBeInTheDocument();
  });
});
