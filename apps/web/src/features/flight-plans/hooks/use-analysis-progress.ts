'use client';

import { useEffect, useRef, useState } from 'react';

import type { RequestWithSession } from '@web/features/drones/types';
import { getAnalysis, type AnalysisState } from '../api/analysis-api';

type Stream = (path: string, init?: RequestInit) => Promise<Response>;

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
): Readonly<{ connection: 'POLLING' | 'STREAMING' | null; state: AnalysisState | null }> {
  const [state, setState] = useState<AnalysisState | null>(null);
  const [connection, setConnection] = useState<'POLLING' | 'STREAMING' | null>(null);
  const stateRef = useRef<AnalysisState | null>(null);
  const connectionRef = useRef<'POLLING' | 'STREAMING' | null>(null);

  useEffect(() => {
    let cancelled = false;
    stateRef.current = null;
    connectionRef.current = null;
    queueMicrotask(() => {
      if (!cancelled) {
        setState(null);
        setConnection(null);
      }
    });
    if (analysisId === null) return;
    let pollingTimer: ReturnType<typeof setTimeout> | undefined;
    let polling = false;
    const update = (incoming: AnalysisState): void => {
      const next = merge(stateRef.current, incoming);
      stateRef.current = next;
      if (!cancelled) setState(next);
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
      setConnection('POLLING');
      void poll();
    };
    const controller = new AbortController();
    void stream(`/analyses/${analysisId}/events`, { signal: controller.signal })
      .then(async (response) => {
        if (response.body === null) throw new Error('Nội dung luồng phân tích không khả dụng');
        if (!cancelled) {
          connectionRef.current = 'STREAMING';
          setConnection('STREAMING');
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
      })
      .catch(() => startPolling());
    return () => {
      cancelled = true;
      controller.abort();
      if (pollingTimer !== undefined) clearTimeout(pollingTimer);
    };
  }, [analysisId, request, stream]);

  return { connection, state };
}
