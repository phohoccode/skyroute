'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { RequestWithSession } from '@web/features/auth/api/api-client';
import { getAnalysis, type AnalysisState } from '../api/analysis-api';

type Stream = (path: string, init?: RequestInit) => Promise<Response>;

export const ANALYSIS_LONG_QUEUE_THRESHOLD_MS = 10_000;

function isTerminal(state: AnalysisState): boolean {
  return state.status === 'COMPLETED' || state.status === 'FAILED';
}

function merge(previous: AnalysisState | null, incoming: AnalysisState): AnalysisState {
  if (previous === null) return incoming;
  if (incoming.lifecycleVersion < previous.lifecycleVersion) return previous;
  if (
    incoming.lifecycleVersion === previous.lifecycleVersion &&
    incoming.updatedAt < previous.updatedAt
  ) {
    return previous;
  }
  return {
    ...incoming,
    progressPercent: Math.max(previous.progressPercent, incoming.progressPercent),
  };
}

function parseFrames(value: string): readonly AnalysisState[] {
  return value.split('\n\n').flatMap((frame) => {
    const data = frame
      .split('\n')
      .find((line) => line.startsWith('data:'))
      ?.slice(5)
      .trim();
    if (data === undefined || data.length === 0) return [];
    try {
      return [JSON.parse(data) as AnalysisState];
    } catch {
      return [];
    }
  });
}

export function useAnalysisProgress(
  analysisId: string | null,
  request: RequestWithSession,
  stream: Stream,
  enabled = true,
): Readonly<{
  connection: 'POLLING' | 'STREAMING' | null;
  isLongQueued: boolean;
  refresh(): void;
  state: AnalysisState | null;
}> {
  const [trackedState, setTrackedState] = useState<Readonly<{
    analysisId: string;
    value: AnalysisState;
  }> | null>(null);
  const [trackedConnection, setTrackedConnection] = useState<Readonly<{
    analysisId: string;
    value: 'POLLING' | 'STREAMING';
  }> | null>(null);
  const stateRef = useRef<AnalysisState | null>(null);
  const connectionRef = useRef<'POLLING' | 'STREAMING' | null>(null);
  const activeAnalysisIdRef = useRef<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [longQueuedAnalysisId, setLongQueuedAnalysisId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    connectionRef.current = null;
    const analysisChanged = activeAnalysisIdRef.current !== analysisId;
    if (analysisChanged) {
      activeAnalysisIdRef.current = analysisId;
      stateRef.current = null;
    }
    queueMicrotask(() => {
      if (!cancelled) {
        if (analysisChanged) setTrackedState(null);
        setTrackedConnection(null);
      }
    });
    if (analysisId === null || !enabled) return;
    let pollingTimer: ReturnType<typeof setTimeout> | undefined;
    let polling = false;
    const controller = new AbortController();
    const update = (incoming: AnalysisState): void => {
      const next = merge(stateRef.current, incoming);
      stateRef.current = next;
      if (!cancelled) setTrackedState({ analysisId, value: next });
    };
    const poll = async (): Promise<void> => {
      if (cancelled || polling || (stateRef.current !== null && isTerminal(stateRef.current)))
        return;
      polling = true;
      try {
        update(await getAnalysis(request, analysisId));
        if (!cancelled && !isTerminal(stateRef.current as AnalysisState)) {
          pollingTimer = setTimeout(() => void poll(), 3_000);
        }
      } catch {
        if (!cancelled) pollingTimer = setTimeout(() => void poll(), 5_000);
      } finally {
        polling = false;
      }
    };
    const startPolling = (): void => {
      if (cancelled || connectionRef.current === 'POLLING') return;
      connectionRef.current = 'POLLING';
      setTrackedConnection({ analysisId, value: 'POLLING' });
      void poll();
    };
    const openStream = async (): Promise<void> => {
      try {
        const response = await stream(`/analyses/${analysisId}/events`, {
          signal: controller.signal,
        });
        if (response.body === null) throw new Error('Nội dung luồng phân tích không khả dụng');
        if (!cancelled) {
          connectionRef.current = 'STREAMING';
          setTrackedConnection({ analysisId, value: 'STREAMING' });
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!cancelled) {
          const part = await reader.read();
          if (part.done) break;
          buffer += decoder.decode(part.value, { stream: true });
          const boundary = buffer.lastIndexOf('\n\n');
          if (boundary < 0) continue;
          parseFrames(buffer.slice(0, boundary)).forEach(update);
          buffer = buffer.slice(boundary + 2);
          if (stateRef.current !== null && isTerminal(stateRef.current)) return;
        }
        if (!cancelled && (stateRef.current === null || !isTerminal(stateRef.current))) {
          startPolling();
        }
      } catch {
        startPolling();
      }
    };
    const synchronize = async (): Promise<void> => {
      try {
        update(await getAnalysis(request, analysisId));
      } catch {
        // The event stream remains authoritative when the initial status request is unavailable.
      }
      if (cancelled || (stateRef.current !== null && isTerminal(stateRef.current))) return;
      await openStream();
    };
    queueMicrotask(() => {
      if (!cancelled) void synchronize();
    });
    return () => {
      cancelled = true;
      controller.abort();
      if (pollingTimer !== undefined) clearTimeout(pollingTimer);
    };
  }, [analysisId, enabled, refreshVersion, request, stream]);

  const currentState = trackedState?.analysisId === analysisId ? trackedState.value : null;
  useEffect(() => {
    if (!enabled || currentState?.status !== 'QUEUED') return;
    const createdAt = Date.parse(currentState.createdAt);
    const queuedFor = Number.isNaN(createdAt) ? 0 : Math.max(0, Date.now() - createdAt);
    const remaining = Math.max(0, ANALYSIS_LONG_QUEUE_THRESHOLD_MS - queuedFor);
    const timer = setTimeout(() => setLongQueuedAnalysisId(analysisId), remaining);
    return () => clearTimeout(timer);
  }, [analysisId, currentState?.createdAt, currentState?.status, enabled]);

  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), []);

  return {
    connection:
      enabled && trackedConnection?.analysisId === analysisId ? trackedConnection.value : null,
    isLongQueued:
      enabled && currentState?.status === 'QUEUED' && longQueuedAnalysisId === analysisId,
    refresh,
    state: currentState,
  };
}
