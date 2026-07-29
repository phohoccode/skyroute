'use client';

import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import { getStatusLabel } from '@web/content/vi/common';
import { getAnalysisFailureMessage } from '@web/content/vi/domain-messages';
import {
  retryAnalysis,
  submitAnalysis,
  type AnalysisState,
  type AnalysisSubmission,
} from '../api/analysis-api';
import { useAnalysisProgress } from '../hooks/use-analysis-progress';
import { StatusBadge } from '@web/components/status/status-badge';
import { getAnalysisStatusPresentation } from '@web/features/flight-plans/status-presentations';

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
    ? 'Không thể bắt đầu phân tích. Vui lòng thử lại sau ít phút.'
    : 'Phân tích không khả dụng.';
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
    <section aria-label="Tiến trình phân tích" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Phân tích sử dụng lộ trình đã lưu mới nhất. Hãy lưu thay đổi cục bộ trước khi bắt đầu.
      </p>
      <button
        className="motion-action inline-flex h-10 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
        disabled={!canAnalyze || submission.isPending || retry.isPending}
        onClick={() => void submission.mutateAsync().catch(() => undefined)}
        type="button"
      >
        {submission.isPending ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : null}
        Phân tích lộ trình
      </button>
      {!canAnalyze ? (
        <p className="text-sm text-warning" role="status">
          {isRouteDirty
            ? 'Hãy lưu thay đổi lộ trình trước khi phân tích.'
            : 'Hãy lưu kế hoạch bay hoàn chỉnh trước khi phân tích.'}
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
            <StatusBadge presentation={getAnalysisStatusPresentation(state.status)} size="md" />
            {progress.connection === 'POLLING' ? (
              <p className="text-xs text-muted-foreground">Đang cập nhật bằng polling</p>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            Giai đoạn: {getStatusLabel(state.progressStage)}
          </p>
          <progress
            aria-label={`Tiến trình phân tích ${state.progressPercent}%`}
            className="h-2 w-full"
            max="100"
            value={state.progressPercent}
          />
          <p className="text-sm">{state.progressPercent}% hoàn thành</p>
          {state.outdated ? (
            <p className="text-sm text-warning">
              Đã lỗi thời: kết quả này dùng phiên bản lộ trình {state.routeVersion}.
            </p>
          ) : null}
          {state.failure !== null ? (
            <p className="text-sm text-destructive">
              {getAnalysisFailureMessage(state.failure.code)}
            </p>
          ) : null}
          {canRetry ? (
            <button
              className="motion-action inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60"
              disabled={retry.isPending}
              onClick={() => void retry.mutateAsync().catch(() => undefined)}
              type="button"
            >
              {retry.isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="size-4" />
              )}
              Thử phân tích lại
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
