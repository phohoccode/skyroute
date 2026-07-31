import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import type * as AnalysisApiModule from '@web/features/flight-plans/api/analysis-api';
import { getAnalysis } from '@web/features/flight-plans/api/analysis-api';
import { useAnalysisProgress } from '@web/features/flight-plans/hooks/use-analysis-progress';

vi.mock('@web/features/flight-plans/api/analysis-api', async (importOriginal) => {
  const original = await importOriginal<typeof AnalysisApiModule>();
  return { ...original, getAnalysis: vi.fn() };
});

function state(overrides: Partial<AnalysisState> = {}): AnalysisState {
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

describe('useAnalysisProgress', () => {
  beforeEach(() => vi.mocked(getAnalysis).mockReset());

  it('falls back to authoritative polling without marking a running job as failed', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(state());
    const stream = vi.fn(async () => {
      throw new Error('stream disconnected');
    });
    const request = vi.fn();
    const { result, unmount } = renderHook(() =>
      useAnalysisProgress('analysis-1', request, stream),
    );

    await waitFor(() => expect(result.current.connection).toBe('POLLING'));
    await waitFor(() => expect(result.current.state?.progressPercent).toBe(82));
    expect(result.current.state?.status).toBe('RUNNING');
    expect(getAnalysis).toHaveBeenCalledWith(request, 'analysis-1');
    unmount();
  });

  it('accepts a terminal SSE event and exposes the final 100 percent state', async () => {
    const completed = state({
      completedAt: '2030-01-01T00:00:05.000Z',
      lifecycleVersion: 3,
      progressPercent: 100,
      progressStage: 'COMPLETED',
      status: 'COMPLETED',
      updatedAt: '2030-01-01T00:00:05.000Z',
    });
    const stream = vi.fn(async () =>
      Promise.resolve(
        new Response(`event: analysis\ndata: ${JSON.stringify(completed)}\n\n`, {
          headers: { 'content-type': 'text/event-stream' },
        }),
      ),
    );
    const request = vi.fn();
    const { result } = renderHook(() => useAnalysisProgress('analysis-1', request, stream));

    await waitFor(() => expect(result.current.state?.status).toBe('COMPLETED'));
    expect(result.current.state?.progressPercent).toBe(100);
    expect(getAnalysis).not.toHaveBeenCalled();
  });
});
