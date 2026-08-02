import { fireEvent, render, screen, within } from '@testing-library/react';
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
      arrivalElapsedSeconds: 100,
      cumulativeDistanceMeters: 1_000,
      departureElapsedSeconds: 130,
      eventType: 'WAYPOINT_ARRIVAL',
      hoverSeconds: 30,
      point: { altitudeMeters: 50, latitude: 10.1, longitude: 106.1, order: 1, type: 'WAYPOINT' },
    },
    {
      arrivalElapsedSeconds: 100,
      cumulativeDistanceMeters: 1_000,
      departureElapsedSeconds: 130,
      eventType: 'WAYPOINT_DEPARTURE',
      hoverSeconds: 30,
      point: { altitudeMeters: 50, latitude: 10.1, longitude: 106.1, order: 1, type: 'WAYPOINT' },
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
  it('renders all route metrics and the ordered full-width timeline', () => {
    render(
      <RouteCalculationPanel
        calculation={calculation}
        error={undefined}
        isLoading={false}
        isOutdated={false}
        onRetry={() => undefined}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Tổng quan lộ trình' })).toBeInTheDocument();
    const metrics = screen.getByLabelText('Chỉ số lộ trình');
    expect(metrics).toHaveClass('sm:grid-cols-2', 'xl:grid-cols-5');
    expect(metrics.querySelectorAll('dt')).toHaveLength(5);
    expect(metrics).toHaveTextContent('Tổng quãng đường2.00 km');
    expect(metrics).toHaveTextContent('Tổng thời gian ước tính3 phút 50 giây');
    expect(metrics).toHaveTextContent('Thời gian di chuyển3 phút 20 giây');
    expect(metrics).toHaveTextContent('Thời gian bay treo30 giây');
    expect(metrics).toHaveTextContent('Thời gian quay về1 phút 40 giây');

    const timeline = screen.getByRole('list', { name: 'Các mốc lộ trình' });
    expect(timeline.tagName).toBe('OL');
    const timelineItems = within(timeline).getAllByRole('listitem');
    expect(timelineItems).toHaveLength(4);
    expect(timelineItems.map((item) => item.querySelector('p')?.textContent)).toEqual([
      'Bắt đầu nhiệm vụ',
      'Đến điểm hành trình 1',
      'Rời điểm hành trình 1',
      'Quay về',
    ]);
    expect(timelineItems[1]).toHaveTextContent('1 phút 40 giây đã trôi qua · 1.00 km');
    expect(timelineItems[1]).toHaveTextContent('Bay treo 30 giây');
    expect(screen.getByLabelText('Chẩn đoán lộ trình')).toHaveTextContent(
      'Chặng lộ trình có tọa độ đầu và cuối giống nhau.',
    );
    expect(screen.getByLabelText('Giả định tính toán')).toHaveTextContent('Tốc độ quay về: 10 m/s');
    expect(screen.queryByText(/mvp-v1/i)).not.toBeInTheDocument();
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
      screen.getByText('Lộ trình đã thay đổi. Hãy lưu để cập nhật các chỉ số.'),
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
