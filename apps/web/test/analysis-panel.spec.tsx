import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import { AnalysisPanel } from '@web/features/flight-plans/components/analysis-panel';
import { ApiClientError } from '@web/features/auth/api/api-client';

function analysisState(overrides: Partial<AnalysisState> = {}): AnalysisState {
  return {
    analysisId: 'analysis-1',
    completedAt: null,
    createdAt: '2030-01-01T00:00:00.000Z',
    failure: null,
    flightPlanId: 'plan-1',
    lifecycleVersion: 2,
    outdated: false,
    progressPercent: 82,
    progressStage: 'WEATHER_DATA_COLLECTION',
    routeVersion: 1,
    status: 'RUNNING',
    updatedAt: '2030-01-01T00:00:01.000Z',
    ...overrides,
  };
}

function renderPanel(
  props: Partial<ComponentProps<typeof AnalysisPanel>> = {},
): ReturnType<typeof vi.fn> {
  const onRetry = vi.fn();
  render(
    <AnalysisPanel
      analysisId="analysis-1"
      connection={null}
      isLongQueued={false}
      isRetrying={false}
      isRouteDirty={false}
      isSubmitting={false}
      onRefresh={vi.fn()}
      onRetry={onRetry}
      onSubmit={vi.fn()}
      retryError={null}
      state={null}
      submissionError={null}
      {...props}
    />,
  );
  return onRetry;
}

describe('AnalysisPanel', () => {
  it('guides an unsaved route without exposing an action that could submit it', () => {
    renderPanel({ analysisId: null, isRouteDirty: true });

    expect(screen.getByRole('status')).toHaveTextContent('Lộ trình có thay đổi chưa lưu');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows submitting and authoritative-state loading separately', () => {
    const view = render(
      <AnalysisPanel
        analysisId={null}
        connection={null}
        isLongQueued={false}
        isRetrying={false}
        isRouteDirty={false}
        isSubmitting
        onRefresh={vi.fn()}
        onRetry={vi.fn()}
        onSubmit={vi.fn()}
        retryError={null}
        state={null}
        submissionError={null}
      />,
    );
    expect(screen.getByText('Đang gửi yêu cầu phân tích')).toBeInTheDocument();

    view.rerender(
      <AnalysisPanel
        analysisId="analysis-1"
        connection={null}
        isLongQueued={false}
        isRetrying={false}
        isRouteDirty={false}
        isSubmitting={false}
        onRefresh={vi.fn()}
        onRetry={vi.fn()}
        onSubmit={vi.fn()}
        retryError={null}
        state={null}
        submissionError={null}
      />,
    );
    expect(screen.getByText(/Đang đồng bộ trạng thái phân tích mới nhất/)).toBeInTheDocument();
  });

  it('renders live progress with explicit aria values and treats polling as degraded connectivity', () => {
    renderPanel({ connection: 'POLLING', state: analysisState() });

    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(screen.getByText('Thu thập dữ liệu thời tiết')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemin', '0');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '82');
    expect(screen.getByText(/Đang đồng bộ trạng thái định kỳ/)).toBeInTheDocument();
    expect(screen.queryByText('Phân tích chưa hoàn tất')).not.toBeInTheDocument();
  });

  it('offers an authoritative refresh when a queued analysis waits longer than expected', () => {
    const onRefresh = vi.fn();
    renderPanel({
      isLongQueued: true,
      onRefresh,
      state: analysisState({
        lifecycleVersion: 0,
        progressPercent: 0,
        progressStage: 'QUEUED',
        status: 'QUEUED',
      }),
    });

    expect(screen.getByText('Phân tích đang chờ lâu hơn bình thường.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại trạng thái' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('maps confirmed queue unavailability without exposing the backend error', () => {
    const onSubmit = vi.fn();
    renderPanel({
      analysisId: null,
      onSubmit,
      submissionError: new ApiClientError('raw infrastructure detail', {
        code: 'ANALYSIS_QUEUE_UNAVAILABLE',
        correlationId: 'correlation-1',
        status: 503,
      }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Dịch vụ phân tích hiện chưa sẵn sàng');
    expect(screen.getByRole('alert')).not.toHaveTextContent('raw infrastructure detail');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('shows a safe failure reason and retry action without a success progress bar', () => {
    const onRetry = renderPanel({
      state: analysisState({
        failure: {
          code: 'WEATHER_MINIMUM_COVERAGE_NOT_MET',
          message: 'internal detail must not render',
          retryable: true,
          stage: 'WEATHER_DATA_COLLECTION',
        },
        progressStage: 'FAILED',
        retryable: true,
        status: 'FAILED',
      }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Dữ liệu dự báo chưa bao phủ đủ lộ trình');
    expect(screen.getByRole('alert')).not.toHaveTextContent('internal detail must not render');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử phân tích lại' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('does not offer retry for a non-retryable failure', () => {
    renderPanel({
      state: analysisState({
        failure: {
          code: 'WEATHER_FORECAST_TIME_UNSUPPORTED',
          message: 'raw provider message',
          retryable: false,
          stage: 'WEATHER_DATA_COLLECTION',
        },
        progressStage: 'FAILED',
        retryable: false,
        status: 'FAILED',
      }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Chọn thời gian bay nằm trong khoảng dự báo',
    );
    expect(screen.queryByRole('button', { name: 'Thử phân tích lại' })).not.toBeInTheDocument();
  });

  it('presents completion without retaining a progress bar', () => {
    renderPanel({
      state: analysisState({
        completedAt: '2030-01-01T00:00:05.000Z',
        progressPercent: 100,
        progressStage: 'COMPLETED',
        status: 'COMPLETED',
      }),
    });

    expect(screen.getByText('Phân tích đã hoàn tất')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});
