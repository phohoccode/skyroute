import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { BatteryAnalysis } from '../src/features/flight-plans/api/analysis-api';
import { BatteryResults } from '../src/features/flight-plans/components/battery-results';

function batteryAnalysis(overrides: Partial<BatteryAnalysis> = {}): BatteryAnalysis {
  return {
    analysisId: '501',
    estimate: {
      assumptions: ['Payload is unknown and is not replaced with an invented payload value.'],
      basisType: 'STANDARD_MODEL',
      confidence: {
        components: { weather: 80 },
        level: 'HIGH',
        reasons: ['PAYLOAD_UNKNOWN'],
        score: 84,
        version: 'battery-confidence-mvp-v1',
      },
      distributionStrategyVersion: 'duration-weighted-route-factor-mvp-v1',
      factorBreakdown: { payload: { assumptions: ['Payload is unknown.'], status: 'unavailable' } },
      factorConfigHash: 'a'.repeat(64),
      factorConfigVersion: 'battery-factor-config-mvp-v1',
      formulaVersion: 'battery-formula-mvp-v1',
      nominalCapacityMilliampHours: null,
      nominalFlightTimeSeconds: 1_800,
      reasonCodes: ['PAYLOAD_UNKNOWN'],
      reserve: {
        capacityBreachTimelineKey: 'return-home',
        expectedMarginPercent: 4,
        expectedPasses: true,
        firstBreachTimelineKey: 'return-home',
        percent: 20,
        policyVersion: 'battery-reserve-policy-mvp-v1',
        thresholdPercent: 20,
        upperMarginPercent: -14,
        upperPasses: false,
      },
      scenarios: {
        expected: { consumptionPercent: 76, finalRemainingPercent: 24 },
        lower: { consumptionPercent: 60, finalRemainingPercent: 40 },
        upper: { consumptionPercent: 114, finalRemainingPercent: -14 },
      },
      totalMissionSeconds: 1_200,
      usableCapacityMilliampHours: null,
      usableFlightTimeSeconds: 1_440,
    },
    findings: [
      {
        code: 'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY',
        isBlocker: true,
        message: 'Upper battery consumption exceeds available capacity before Return Home.',
        recommendation: 'Shorten the route or use a battery with more usable capacity.',
        severity: 'CRITICAL',
        timelineKey: 'return-home',
      },
    ],
    outdated: false,
    routeVersion: 4,
    status: 'COMPLETED',
    timeline: [
      {
        cumulativeDistanceMeters: 0,
        cumulativeElapsedSeconds: 0,
        eventOrder: 0,
        eventType: 'MISSION_START',
        expectedCumulativeConsumptionPercent: 0,
        expectedRemainingMilliampHours: null,
        expectedRemainingPercent: 100,
        expectedReserveMarginPercent: 80,
        latitude: 16,
        longitude: 108,
        lowerCumulativeConsumptionPercent: 0,
        lowerRemainingMilliampHours: null,
        lowerRemainingPercent: 100,
        segmentIndex: 0,
        segmentType: 'OUTBOUND',
        timelineKey: 'home',
        upperCumulativeConsumptionPercent: 0,
        upperRemainingMilliampHours: null,
        upperRemainingPercent: 100,
        upperReserveMarginPercent: 80,
        waypointOrder: 0,
        waypointType: 'HOME',
      },
      {
        cumulativeDistanceMeters: 2_000,
        cumulativeElapsedSeconds: 1_200,
        eventOrder: 1,
        eventType: 'RETURN_HOME_START',
        expectedCumulativeConsumptionPercent: 76,
        expectedRemainingMilliampHours: null,
        expectedRemainingPercent: 24,
        expectedReserveMarginPercent: 4,
        latitude: 16.02,
        longitude: 108.02,
        lowerCumulativeConsumptionPercent: 60,
        lowerRemainingMilliampHours: null,
        lowerRemainingPercent: 40,
        segmentIndex: 1,
        segmentType: 'RETURN_HOME',
        timelineKey: 'return-home',
        upperCumulativeConsumptionPercent: 114,
        upperRemainingMilliampHours: null,
        upperRemainingPercent: -14,
        upperReserveMarginPercent: -34,
        waypointOrder: 1,
        waypointType: 'WAYPOINT',
      },
    ],
    ...overrides,
  };
}

function renderResults(overrides: Partial<ComponentProps<typeof BatteryResults>> = {}) {
  return render(
    <BatteryResults
      analysis={batteryAnalysis()}
      error={false}
      isLoading={false}
      isPreviousResult={false}
      isRouteDirty={false}
      isRunning={false}
      onEditBatterySettings={vi.fn()}
      onRetry={vi.fn()}
      onSelectTimelinePoint={vi.fn()}
      previousAnalysis={undefined}
      selectedTimelineKey="home"
      {...overrides}
    />,
  );
}

describe('BatteryResults', () => {
  it('renders unbounded upper consumption, unavailable mAh, reserve and the safety disclaimer', () => {
    renderResults();

    expect(screen.getByText('76.0% / 114.0%')).toBeInTheDocument();
    expect(screen.getAllByText(/Không có dữ liệu/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/ước tính có mức tin cậy cao vẫn có thể cho thấy pin không đủ/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/không bảo đảm vận hành an toàn/i)).toBeInTheDocument();
    expect(screen.getByText('Vi phạm được ghi nhận')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tập trung dòng thời gian và bản đồ' })).toHaveClass(
      'min-h-11',
    );
  });

  it('explains a high-reserve blocker with capacity evidence and an edit action', () => {
    const onEditBatterySettings = vi.fn();
    const source = batteryAnalysis();
    renderResults({
      analysis: {
        ...source,
        estimate: {
          ...source.estimate!,
          reserve: {
            ...source.estimate!.reserve,
            percent: 99,
            thresholdPercent: 99,
            upperMarginPercent: -19,
            upperPasses: false,
          },
          scenarios: {
            ...source.estimate!.scenarios,
            upper: { consumptionPercent: 20, finalRemainingPercent: 80 },
          },
          usableCapacityMilliampHours: 5_000,
        },
        findings: [
          {
            code: 'BATTERY_RETURN_RESERVE_NOT_MET',
            isBlocker: true,
            message: 'raw backend message',
            recommendation: 'raw backend recommendation',
            severity: 'CRITICAL',
            timelineKey: 'return-home',
          },
        ],
      },
      onEditBatterySettings,
    });

    expect(
      screen.getByRole('heading', {
        name: 'Pin không đủ cho lộ trình với mức dự phòng đã chọn',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('50 mAh')).toBeInTheDocument();
    expect(screen.getByText('1000 mAh')).toBeInTheDocument();
    expect(screen.getByText('950 mAh')).toBeInTheDocument();
    expect(screen.queryByText('raw backend message')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh pin và tỷ lệ dự phòng' }));
    expect(onEditBatterySettings).toHaveBeenCalledOnce();
  });

  it('supports keyboard timeline selection and directs the selection to the map callback', () => {
    const onSelectTimelinePoint = vi.fn();
    renderResults({ onSelectTimelinePoint });

    const timelinePoint = screen.getByLabelText(/Bắt đầu quay về tại 20 phút 0 giây/i);
    fireEvent.focus(timelinePoint);
    expect(onSelectTimelinePoint).not.toHaveBeenCalled();

    fireEvent.keyDown(timelinePoint, {
      key: 'Enter',
    });
    expect(onSelectTimelinePoint).toHaveBeenCalledTimes(1);
    expect(onSelectTimelinePoint).toHaveBeenLastCalledWith('return-home');

    const focusMapButton = screen.getByRole('button', {
      name: 'Tập trung Bắt đầu quay về trên bản đồ',
    });
    expect(focusMapButton).toHaveClass('size-11');
    expect(focusMapButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(focusMapButton);

    expect(onSelectTimelinePoint).toHaveBeenCalledTimes(2);
    expect(onSelectTimelinePoint).toHaveBeenLastCalledWith('return-home');
  });

  it('renders loading, error retry, previous-result, and outdated states without hiding the prior result', () => {
    const { rerender } = renderResults({ analysis: undefined, isLoading: true });
    expect(screen.getByRole('status', { name: 'Đang tải ước tính pin' })).toBeInTheDocument();

    rerender(
      <BatteryResults
        analysis={undefined}
        error
        isLoading={false}
        isPreviousResult={false}
        isRouteDirty={false}
        isRunning={false}
        onEditBatterySettings={vi.fn()}
        onRetry={vi.fn()}
        onSelectTimelinePoint={vi.fn()}
        previousAnalysis={undefined}
        selectedTimelineKey={null}
      />,
    );
    expect(screen.getByRole('button', { name: 'Thử tải lại chi tiết pin' })).toBeInTheDocument();

    rerender(
      <BatteryResults
        analysis={undefined}
        error={false}
        isLoading={false}
        isPreviousResult
        isRouteDirty
        isRunning
        onEditBatterySettings={vi.fn()}
        onRetry={vi.fn()}
        onSelectTimelinePoint={vi.fn()}
        previousAnalysis={batteryAnalysis({ outdated: true })}
        selectedTimelineKey="home"
      />,
    );
    expect(screen.getByText(/Đang hiển thị kết quả pin trước đó/)).toBeInTheDocument();
    expect(screen.getByText(/Ước tính pin này thuộc lộ trình cũ/)).toBeInTheDocument();
  });
});
