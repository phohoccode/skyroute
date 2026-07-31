import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import type * as AnalysisApiModule from '@web/features/flight-plans/api/analysis-api';
import { AnalysisPanel } from '@web/features/flight-plans/components/analysis-panel';
import { retryAnalysis } from '@web/features/flight-plans/api/analysis-api';

const progressHarness = vi.hoisted(() => ({
  connection: null as 'POLLING' | 'STREAMING' | null,
  state: null as AnalysisState | null,
}));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request: vi.fn(), stream: vi.fn() }),
}));

vi.mock('@web/features/flight-plans/hooks/use-analysis-progress', () => ({
  useAnalysisProgress: () => ({
    connection: progressHarness.connection,
    state: progressHarness.state,
  }),
}));

vi.mock('@web/features/flight-plans/api/analysis-api', async (importOriginal) => {
  const original = await importOriginal<typeof AnalysisApiModule>();
  return {
    ...original,
    retryAnalysis: vi.fn(async () => ({ id: 'analysis-retry', status: 'QUEUED' as const })),
    submitAnalysis: vi.fn(async () => ({ id: 'analysis-new', status: 'QUEUED' as const })),
  };
});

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

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  const onAnalysisIdChange = vi.fn();
  const onAnalysisStateChange = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <AnalysisPanel
        analysisId="analysis-1"
        flightPlanId="plan-1"
        isRouteDirty={false}
        onAnalysisIdChange={onAnalysisIdChange}
        onAnalysisStateChange={onAnalysisStateChange}
        routeVersion={1}
      />
    </QueryClientProvider>,
  );
  return { onAnalysisIdChange, onAnalysisStateChange };
}

describe('AnalysisPanel', () => {
  beforeEach(() => {
    progressHarness.connection = null;
    progressHarness.state = null;
    vi.mocked(retryAnalysis).mockReset();
    vi.mocked(retryAnalysis).mockResolvedValue({ id: 'analysis-retry', status: 'QUEUED' });
  });

  it('keeps the idle action available before an analysis is submitted', () => {
    renderPanel();

    expect(screen.getByRole('button', { name: 'Phân tích chuyến bay' })).toBeEnabled();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('renders the live percentage and localized stage without treating polling as failure', () => {
    progressHarness.connection = 'POLLING';
    progressHarness.state = analysisState();
    renderPanel();

    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(screen.getByText('Thu thập dữ liệu thời tiết')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '82');
    expect(screen.getByText(/Đang đồng bộ trạng thái/)).toBeInTheDocument();
    expect(screen.queryByText('Phân tích chưa hoàn tất')).not.toBeInTheDocument();
  });

  it('shows the persisted failure reason and retry action without a success progress bar', async () => {
    progressHarness.state = analysisState({
      failure: {
        code: 'WEATHER_MINIMUM_COVERAGE_NOT_MET',
        message: 'internal detail must not render',
        retryable: true,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressStage: 'FAILED',
      retryable: true,
      status: 'FAILED',
    });
    const { onAnalysisIdChange } = renderPanel();

    expect(screen.getByRole('alert')).toHaveTextContent('Phân tích chưa hoàn tất');
    expect(screen.getByRole('alert')).toHaveClass('w-full');
    expect(screen.getByRole('alert')).toHaveTextContent('Dữ liệu dự báo chưa bao phủ đủ lộ trình');
    expect(screen.getByRole('alert')).not.toHaveTextContent('internal detail must not render');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thử phân tích lại' }));
    await waitFor(() =>
      expect(retryAnalysis).toHaveBeenCalledWith(expect.any(Function), 'analysis-1'),
    );
    expect(onAnalysisIdChange).toHaveBeenCalledWith('analysis-retry');
  });

  it('guides correction and does not offer retry for a non-retryable time error', () => {
    progressHarness.state = analysisState({
      failure: {
        code: 'WEATHER_FORECAST_TIME_UNSUPPORTED',
        message: 'raw provider message',
        retryable: false,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressStage: 'FAILED',
      retryable: false,
      status: 'FAILED',
    });
    renderPanel();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Chọn thời gian bay nằm trong khoảng dự báo được hỗ trợ',
    );
    expect(screen.queryByRole('button', { name: 'Thử phân tích lại' })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('uses a safe fallback when a failed analysis has no persisted reason', () => {
    progressHarness.state = analysisState({
      failure: null,
      progressStage: 'FAILED',
      retryable: false,
      status: 'FAILED',
    });
    renderPanel();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không thể hoàn tất phân tích tại thời điểm này.',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Bước tiếp theo');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('locks the retry action while a retry request is pending', async () => {
    let resolveRetry: ((value: { id: string; status: 'QUEUED' }) => void) | undefined;
    vi.mocked(retryAnalysis).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve;
        }),
    );
    progressHarness.state = analysisState({
      failure: {
        code: 'WEATHER_MINIMUM_COVERAGE_NOT_MET',
        message: 'internal detail',
        retryable: true,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressStage: 'FAILED',
      retryable: true,
      status: 'FAILED',
    });
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Thử phân tích lại' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Thử phân tích lại' })).toBeDisabled(),
    );

    await act(async () => {
      resolveRetry?.({ id: 'analysis-retry', status: 'QUEUED' });
    });
  });

  it('presents a completed analysis as a final 100 percent result', () => {
    progressHarness.state = analysisState({
      completedAt: '2030-01-01T00:00:05.000Z',
      progressPercent: 100,
      progressStage: 'COMPLETED',
      status: 'COMPLETED',
    });
    renderPanel();

    expect(screen.getByText('Hoàn tất phân tích')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '100');
    expect(screen.queryByRole('button', { name: 'Thử phân tích lại' })).not.toBeInTheDocument();
  });
});
