import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import { AnalysisPanel } from '@web/features/flight-plans/components/analysis-panel';
import { ApiClientError } from '@web/features/auth/api/api-client';
import type { AnalysisEligibility } from '@web/features/flight-plans/analysis-eligibility';
import { getAnalysisFailurePresentation } from '@web/features/flight-plans/analysis-failure-presentation';

const eligible: AnalysisEligibility = {
  eligible: true,
  flightPlanId: 'plan-1',
  routeVersion: 1,
  status: 'ELIGIBLE',
};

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
  const onFailureAction = vi.fn();
  const state = props.state ?? null;
  const analysisEligibility = props.analysisEligibility ?? eligible;
  render(
    <AnalysisPanel
      analysisId="analysis-1"
      analysisEligibility={analysisEligibility}
      connection={null}
      failurePresentation={
        state?.status === 'FAILED'
          ? getAnalysisFailurePresentation(state, analysisEligibility)
          : null
      }
      isFailureActionPending={false}
      isLongQueued={false}
      isSubmitting={false}
      onFailureAction={onFailureAction}
      onRefresh={vi.fn()}
      onSubmit={vi.fn()}
      retryError={null}
      state={state}
      submissionError={null}
      {...props}
    />,
  );
  return onFailureAction;
}

describe('AnalysisPanel', () => {
  it('guides an unsaved route without exposing an action that could submit it', () => {
    renderPanel({
      analysisId: null,
      analysisEligibility: {
        eligible: false,
        message: 'Lộ trình có thay đổi chưa lưu. Hãy lưu kế hoạch rồi bắt đầu phân tích.',
        reason: 'UNSAVED_CHANGES',
        status: 'INELIGIBLE',
      },
    });

    expect(screen.getByRole('status')).toHaveTextContent('Lộ trình có thay đổi chưa lưu');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows submitting and authoritative-state loading separately', () => {
    const view = render(
      <AnalysisPanel
        analysisId={null}
        analysisEligibility={eligible}
        connection={null}
        failurePresentation={null}
        isFailureActionPending={false}
        isLongQueued={false}
        isSubmitting
        onFailureAction={vi.fn()}
        onRefresh={vi.fn()}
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
        analysisEligibility={eligible}
        connection={null}
        failurePresentation={null}
        isFailureActionPending={false}
        isLongQueued={false}
        isSubmitting={false}
        onFailureAction={vi.fn()}
        onRefresh={vi.fn()}
        onSubmit={vi.fn()}
        retryError={null}
        state={null}
        submissionError={null}
      />,
    );
    expect(screen.getByText(/Đang kiểm tra trạng thái phân tích/)).toBeInTheDocument();
  });

  it('renders live progress with explicit aria values and treats polling as degraded connectivity', () => {
    renderPanel({ connection: 'POLLING', state: analysisState() });

    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(screen.getByText('Thu thập dữ liệu thời tiết')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemin', '0');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '82');
    expect(screen.getByText(/SkyRoute đang kiểm tra định kỳ/)).toBeInTheDocument();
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

  it('shows a safe temporary failure and analysis action without a success progress bar', () => {
    const onFailureAction = renderPanel({
      state: analysisState({
        failure: {
          code: 'WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE',
          message: 'internal detail must not render',
          retryable: true,
          stage: 'WEATHER_DATA_COLLECTION',
        },
        progressStage: 'FAILED',
        retryable: true,
        status: 'FAILED',
      }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Dịch vụ dữ liệu tạm thời gián đoạn');
    expect(screen.getByRole('alert')).not.toHaveTextContent('internal detail must not render');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Phân tích lại' }));
    expect(onFailureAction).toHaveBeenCalledOnce();
  });

  it('routes a forecast-window failure to the time field', () => {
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

    expect(screen.getByRole('alert')).toHaveTextContent('Thời gian nằm ngoài khoảng dự báo');
    expect(screen.getByRole('button', { name: 'Chọn lại thời gian' })).toBeInTheDocument();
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
