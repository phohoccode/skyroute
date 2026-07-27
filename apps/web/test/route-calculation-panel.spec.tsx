import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RouteCalculationPanel } from '@web/features/flight-plans/components/route-calculation-panel';
import type { RouteCalculation } from '@web/features/flight-plans/types';

const calculation: RouteCalculation = {
  calculationVersion: 'mvp-v1',
  diagnostics: [
    {
      code: 'ZERO_LENGTH_SEGMENT',
      message: 'This segment has identical start and end coordinates.',
      segmentIndices: [0],
    },
  ],
  kpis: {
    outboundDistanceMeters: 1_000,
    outboundTravelSeconds: 100,
    reserveTimeSeconds: null,
    returnDistanceMeters: 1_000,
    returnSpeedMps: 10,
    returnTravelSeconds: 100,
    segmentCount: 2,
    totalDistanceMeters: 2_000,
    totalHoverSeconds: 30,
    totalMissionSeconds: 230,
    totalTravelSeconds: 200,
    waypointCount: 2,
  },
  routeVersion: 3,
  segments: [],
  timeline: [
    {
      arrivalElapsedSeconds: 0,
      cumulativeDistanceMeters: 0,
      departureElapsedSeconds: 0,
      eventType: 'MISSION_START',
      hoverSeconds: 0,
      point: { altitudeMeters: 30, latitude: 10, longitude: 106, order: 0, type: 'HOME' },
    },
    {
      arrivalElapsedSeconds: 230,
      cumulativeDistanceMeters: 2_000,
      departureElapsedSeconds: 230,
      eventType: 'RETURN_HOME',
      hoverSeconds: 0,
      point: { altitudeMeters: 30, latitude: 10, longitude: 106, order: 0, type: 'HOME' },
    },
  ],
};

describe('RouteCalculationPanel', () => {
  it('renders server calculation KPI, timeline, and non-blocking diagnostics', () => {
    render(
      <RouteCalculationPanel
        calculation={calculation}
        error={undefined}
        isLoading={false}
        isOutdated={false}
        onRetry={() => undefined}
      />,
    );

    expect(screen.getByText('Tổng quãng đường')).toBeInTheDocument();
    expect(screen.getByText('2.00 km')).toBeInTheDocument();
    expect(screen.getByText('Dòng thời gian lộ trình')).toBeInTheDocument();
    expect(screen.getByText('Bắt đầu nhiệm vụ')).toBeInTheDocument();
    expect(screen.getByText('Quay về')).toBeInTheDocument();
    expect(screen.getByLabelText('Chẩn đoán lộ trình')).toHaveTextContent(
      'Chặng lộ trình có tọa độ đầu và cuối giống nhau.',
    );
    expect(screen.queryByText(/Safety score/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Weather impact/i)).not.toBeInTheDocument();
  });

  it('hides stale saved KPI until the local route is saved', () => {
    render(
      <RouteCalculationPanel
        calculation={calculation}
        error={undefined}
        isLoading={false}
        isOutdated
        onRetry={() => undefined}
      />,
    );

    expect(
      screen.getByText('Kết quả tính lộ trình đã lỗi thời cho đến khi lưu thay đổi cục bộ.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Tổng quãng đường')).not.toBeInTheDocument();
  });

  it('displays a retry action for calculation failures', () => {
    const onRetry = vi.fn();
    render(
      <RouteCalculationPanel
        calculation={undefined}
        error="We could not calculate the saved route. Try again."
        isLoading={false}
        isOutdated={false}
        onRetry={onRetry}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Thử tính lại' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
