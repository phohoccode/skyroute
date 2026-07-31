import { act, renderHook, waitFor } from '@testing-library/react';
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

  it('loads authoritative state before streaming and falls back to polling after disconnect', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(state());
    const stream = vi.fn(async () => {
      throw new Error('stream disconnected');
    });
    const request = vi.fn();
    const { result, unmount } = renderHook(() =>
      useAnalysisProgress('analysis-1', request, stream),
    );

    await waitFor(() => expect(result.current.connection).toBe('POLLING'));
    expect(result.current.state?.status).toBe('RUNNING');
    expect(getAnalysis).toHaveBeenCalledWith(request, 'analysis-1');
    expect(stream).toHaveBeenCalledWith('/analyses/analysis-1/events', {
      signal: expect.any(AbortSignal),
    });
    unmount();
  });

  it('does not open an event stream when the authoritative state is terminal', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(
      state({
        completedAt: '2030-01-01T00:00:05.000Z',
        progressPercent: 100,
        progressStage: 'COMPLETED',
        status: 'COMPLETED',
      }),
    );
    const stream = vi.fn();
    const request = vi.fn();
    const { result } = renderHook(() => useAnalysisProgress('analysis-1', request, stream));

    await waitFor(() => expect(result.current.state?.status).toBe('COMPLETED'));
    expect(stream).not.toHaveBeenCalled();
  });

  it('aborts updates when closed, preserves state, and resynchronizes on reopen', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(state());
    const signals: AbortSignal[] = [];
    const stream = vi.fn(
      (_path: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal === undefined || signal === null) return;
          signals.push(signal);
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const request = vi.fn();
    const { result, rerender, unmount } = renderHook(
      ({ enabled }) => useAnalysisProgress('analysis-1', request, stream, enabled),
      { initialProps: { enabled: true } },
    );

    await waitFor(() => expect(result.current.state?.progressPercent).toBe(82));
    await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
    rerender({ enabled: false });
    await waitFor(() => expect(signals[0]?.aborted).toBe(true));
    expect(result.current.state?.progressPercent).toBe(82);
    expect(result.current.connection).toBeNull();

    rerender({ enabled: true });
    await waitFor(() => expect(getAnalysis).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(stream).toHaveBeenCalledTimes(2));
    expect(result.current.state?.progressPercent).toBe(82);
    unmount();
  });

  it('refreshes authoritative state without submitting another analysis', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(state());
    const stream = vi.fn(
      (_path: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const request = vi.fn();
    const { result, unmount } = renderHook(() =>
      useAnalysisProgress('analysis-1', request, stream),
    );

    await waitFor(() => expect(getAnalysis).toHaveBeenCalledTimes(1));
    act(() => result.current.refresh());
    await waitFor(() => expect(getAnalysis).toHaveBeenCalledTimes(2));
    unmount();
  });

  it('marks an analysis that has remained queued beyond the expected threshold', async () => {
    vi.mocked(getAnalysis).mockResolvedValue(
      state({
        createdAt: '2020-01-01T00:00:00.000Z',
        lifecycleVersion: 0,
        progressPercent: 0,
        progressStage: 'QUEUED',
        status: 'QUEUED',
      }),
    );
    const stream = vi.fn(
      (_path: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const { result, unmount } = renderHook(() =>
      useAnalysisProgress('analysis-1', vi.fn(), stream),
    );

    await waitFor(() => expect(result.current.isLongQueued).toBe(true));
    unmount();
  });
});
