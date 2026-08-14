import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { WeatherAnalysis } from '@web/features/flight-plans/api/analysis-api';
import { WeatherResults } from '@web/features/flight-plans/components/weather-results';

function weatherAnalysis(overrides: Partial<WeatherAnalysis> = {}): WeatherAnalysis {
  return {
    analysisId: '101',
    findings: [
      {
        code: 'WEATHER_WIND_BLOCKER',
        isBlocker: true,
        measuredValue: 14,
        message: 'Wind exceeds the configured drone limit.',
        recommendation: 'Reschedule or use a suitable drone.',
        sampleKey: 'home',
        severity: 'CRITICAL',
        threshold: 12,
      },
    ],
    outdated: false,
    provider: {
      attribution: { licenseUrl: 'https://open-meteo.com/en/license', required: true },
      confidence: 67,
      confidenceLevel: 'MEDIUM',
      confidenceReasons: ['PARTIAL_SAMPLE_COVERAGE', 'STALE_FALLBACK_USED'],
      coverage: {
        failedSampleCount: 0,
        minimumRatio: 0.75,
        sampleCount: 2,
        staleSampleCount: 1,
        successSampleCount: 1,
        usableSampleCount: 2,
        usableSampleRatio: 1,
      },
      effectiveWindLimitMps: 12,
      freshness: 'STALE',
      name: 'Open-Meteo',
      rulesVersion: 'weather-rules-mvp-v1',
      samplingStrategyVersion: 'weather-sampling-mvp-v1',
      state: 'AVAILABLE',
      status: 'PARTIAL',
    },
    refresh: { eligible: true },
    routeVersion: 3,
    samples: [
      {
        cacheHit: false,
        condition: 'rain',
        expiresAt: '2030-01-01T11:00:00.000Z',
        failureCode: null,
        forecastAt: '2030-01-01T10:00:00.000Z',
        fetchedAt: '2030-01-01T09:00:00.000Z',
        freshness: 'STALE_FALLBACK',
        latitude: 16,
        longitude: 108,
        precipitationAmountMillimeters: 1.5,
        precipitationProbabilityPercent: 70,
        sampleKey: 'home',
        sampleType: 'HOME',
        segmentIndex: null,
        staleAgeSeconds: 90,
        status: 'STALE_FALLBACK',
        targetAt: '2030-01-01T10:30:00.000Z',
        temperatureCelsius: 28,
        visibilityMeters: 8_000,
        waypointOrder: 0,
        windDirectionDegrees: 360,
        windGustMetersPerSecond: 15,
        windSpeedMetersPerSecond: 14,
      },
      {
        cacheHit: true,
        condition: null,
        expiresAt: null,
        failureCode: 'WEATHER_PROVIDER_TIMEOUT',
        forecastAt: null,
        fetchedAt: null,
        freshness: 'UNAVAILABLE',
        latitude: 16.1,
        longitude: 108.1,
        precipitationAmountMillimeters: null,
        precipitationProbabilityPercent: null,
        sampleKey: 'waypoint-1',
        sampleType: 'WAYPOINT',
        segmentIndex: null,
        staleAgeSeconds: null,
        status: 'FAILED',
        targetAt: '2030-01-01T10:45:00.000Z',
        temperatureCelsius: null,
        visibilityMeters: null,
        waypointOrder: 1,
        windDirectionDegrees: null,
        windGustMetersPerSecond: null,
        windSpeedMetersPerSecond: null,
      },
    ],
    ...overrides,
  };
}

function renderWeather(analysis = weatherAnalysis()) {
  const onRefresh = vi.fn();
  const onSelectSample = vi.fn();
  render(
    <WeatherResults
      analysis={analysis}
      error={false}
      isLoading={false}
      isPreviousResult={false}
      isRefreshing={false}
      isRouteDirty={false}
      onRefresh={onRefresh}
      onRetry={vi.fn()}
      onSelectSample={onSelectSample}
      previousAnalysis={undefined}
      selectedSampleKey={null}
    />,
  );
  return { onRefresh, onSelectSample };
}

describe('WeatherResults', () => {
  it('renders server-provided stale, partial, source, and blocker information without raw failures', () => {
    renderWeather();

    expect(
      screen.getByText(
        'Kết quả thời tiết chưa đầy đủ. Hãy xem các mẫu lộ trình không khả dụng và đã cũ trước khi dùng kết quả.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Gió vượt giới hạn gió hiệu dụng của drone/)).toHaveLength(2);
    expect(screen.getByText('Dữ liệu dự phòng đã cũ')).toBeInTheDocument();
    expect(screen.getByLabelText('360 độ B, gió thổi từ hướng này')).toBeInTheDocument();
    expect(screen.getAllByText('Dữ liệu mới đến:')).toHaveLength(2);
    expect(
      screen.getByText(/Hướng gió cho biết gió thổi từ đâu theo dữ liệu Open-Meteo/),
    ).toBeInTheDocument();
    expect(screen.queryByText('WEATHER_PROVIDER_TIMEOUT')).not.toBeInTheDocument();
  });

  it('focuses map samples and prevents refresh for a previous or dirty route result', () => {
    const { onRefresh, onSelectSample } = renderWeather();
    const focusButton = screen.getAllByRole('button', {
      name: 'Tập trung bản đồ',
    })[0] as HTMLButtonElement;
    expect(focusButton).toHaveClass('min-h-11');
    fireEvent.click(focusButton);
    expect(onSelectSample).toHaveBeenCalledWith('home');
    fireEvent.click(screen.getByRole('button', { name: 'Lấy dữ liệu thời tiết mới' }));
    expect(onRefresh).toHaveBeenCalledOnce();

    render(
      <WeatherResults
        analysis={weatherAnalysis()}
        error={false}
        isLoading={false}
        isPreviousResult
        isRefreshing={false}
        isRouteDirty
        onRefresh={vi.fn()}
        onRetry={vi.fn()}
        onSelectSample={vi.fn()}
        previousAnalysis={weatherAnalysis()}
        selectedSampleKey={null}
      />,
    );
    expect(screen.getAllByRole('button', { name: 'Lấy dữ liệu thời tiết mới' })[1]).toBeDisabled();
    expect(screen.getByText(/Kết quả thời tiết trước đó được hiển thị/)).toBeInTheDocument();
  });
});
