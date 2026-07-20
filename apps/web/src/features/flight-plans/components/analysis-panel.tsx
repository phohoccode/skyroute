'use client';

import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import {
  retryAnalysis,
  submitAnalysis,
  type AnalysisState,
  type AnalysisSubmission,
} from '../api/analysis-api';
import { useAnalysisProgress } from '../hooks/use-analysis-progress';

type AnalysisPanelProps = Readonly<{
  analysisId: string | null;
  flightPlanId: string | undefined;
  isRouteDirty: boolean;
  onAnalysisIdChange(analysisId: string): void;
  onAnalysisStateChange(state: AnalysisState | null): void;
  routeVersion: number | undefined;
}>;

function messageFor(error: unknown): string {
  return error instanceof Error
    ? 'Analysis could not be started. Try again shortly.'
    : 'Analysis is unavailable.';
}

export function AnalysisPanel({
  analysisId,
  flightPlanId,
  isRouteDirty,
  onAnalysisIdChange,
  onAnalysisStateChange,
  routeVersion,
}: AnalysisPanelProps) {
  const { request, stream } = useAuth();
  const submission = useMutation({
    mutationFn: async (): Promise<AnalysisSubmission> => {
      if (flightPlanId === undefined || routeVersion === undefined)
        throw new Error('PLAN_NOT_SAVED');
      return submitAnalysis(request, flightPlanId, routeVersion);
    },
    onSuccess: (result) => onAnalysisIdChange(result.id),
  });
  const retry = useMutation({
    mutationFn: async (): Promise<AnalysisSubmission> => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return retryAnalysis(request, analysisId);
    },
    onSuccess: (result) => onAnalysisIdChange(result.id),
  });
  const progress = useAnalysisProgress(analysisId, request, stream);
  const state = progress.state;
  useEffect(() => onAnalysisStateChange(state), [onAnalysisStateChange, state]);
  const canAnalyze = flightPlanId !== undefined && routeVersion !== undefined && !isRouteDirty;
  const canRetry = state?.status === 'FAILED' && state.retryable === true && !state.outdated;

  return (
    <section aria-label="Analysis progress" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Analysis uses the latest saved route. Save local route changes before starting.
      </p>
      <button
        className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
        disabled={!canAnalyze || submission.isPending || retry.isPending}
        onClick={() => void submission.mutateAsync().catch(() => undefined)}
        type="button"
      >
        {submission.isPending ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : null}
        Analyze route
      </button>
      {!canAnalyze ? (
        <p className="text-sm text-warning" role="status">
          {isRouteDirty
            ? 'Save route changes before analysis.'
            : 'Save a complete flight plan before analysis.'}
        </p>
      ) : null}
      {submission.isError || retry.isError ? (
        <p className="text-sm text-destructive" role="alert">
          {messageFor(submission.error ?? retry.error)}
        </p>
      ) : null}
      {state === null ? null : (
        <div className="space-y-3 border p-3" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">{state.status}</p>
            {progress.connection === 'POLLING' ? (
              <p className="text-xs text-muted-foreground">Updating by polling</p>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">Stage: {state.progressStage}</p>
          <progress
            aria-label={`Analysis progress ${state.progressPercent}%`}
            className="h-2 w-full"
            max="100"
            value={state.progressPercent}
          />
          <p className="text-sm">{state.progressPercent}% complete</p>
          {state.outdated ? (
            <p className="text-sm text-warning">
              Outdated: this result uses route version {state.routeVersion}.
            </p>
          ) : null}
          {state.failure !== null ? (
            <p className="text-sm text-destructive">{state.failure.message}</p>
          ) : null}
          {canRetry ? (
            <button
              className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60"
              disabled={retry.isPending}
              onClick={() => void retry.mutateAsync().catch(() => undefined)}
              type="button"
            >
              {retry.isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="size-4" />
              )}
              Retry analysis
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
