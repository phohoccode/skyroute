'use client';

import { CircleAlert, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';

import { useAuth } from '@web/features/auth/hooks/use-auth';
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

const stagePresentation: Readonly<
  Record<string, Readonly<{ description: string; title: string }>>
> = {
  BATTERY_ESTIMATION: {
    description: 'Đang ước tính mức tiêu thụ và dự trữ pin theo lộ trình.',
    title: 'Ước tính pin',
  },
  COMPLETED: {
    description: 'Kết quả mới nhất đã sẵn sàng để xem xét.',
    title: 'Hoàn tất phân tích',
  },
  FINALIZING: {
    description: 'Đang lưu kết quả và hoàn thiện báo cáo.',
    title: 'Hoàn thiện kết quả',
  },
  HARD_RULE_EVALUATION: {
    description: 'Đang kiểm tra các quy tắc có thể chặn kế hoạch.',
    title: 'Kiểm tra quy tắc an toàn',
  },
  QUEUED: {
    description: 'Phân tích đang chờ worker tiếp nhận.',
    title: 'Đang chờ xử lý',
  },
  RESTRICTED_ZONE_ANALYSIS: {
    description: 'Đang đối chiếu lộ trình với các khu vực hạn chế.',
    title: 'Kiểm tra khu vực hạn chế',
  },
  ROUTE_PREPARATION: {
    description: 'Đang chuẩn bị các chặng và điểm lấy mẫu trên lộ trình.',
    title: 'Chuẩn bị lộ trình',
  },
  SAFETY_SCORING: {
    description: 'Đang tổng hợp phát hiện và tính điểm an toàn.',
    title: 'Tổng hợp đánh giá',
  },
  SNAPSHOT_VALIDATION: {
    description: 'Đang kiểm tra dữ liệu đầu vào đã lưu của kế hoạch.',
    title: 'Kiểm tra dữ liệu kế hoạch',
  },
  TERRAIN_DATA_COLLECTION: {
    description: 'Đang thu thập cao độ địa hình dọc theo lộ trình.',
    title: 'Thu thập dữ liệu địa hình',
  },
  TERRAIN_EVALUATION: {
    description: 'Đang đánh giá khoảng cách giữa lộ trình và địa hình.',
    title: 'Đánh giá địa hình',
  },
  WEATHER_DATA_COLLECTION: {
    description: 'Đang thu thập dự báo tại các điểm trên lộ trình.',
    title: 'Thu thập dữ liệu thời tiết',
  },
  WEATHER_EVALUATION: {
    description: 'Đang đánh giá gió, mưa và tầm nhìn theo giới hạn của drone.',
    title: 'Đánh giá thời tiết',
  },
};

function getStagePresentation(stage: string) {
  return (
    stagePresentation[stage] ?? {
      description: 'Hệ thống đang tiếp tục xử lý kế hoạch bay.',
      title: 'Đang phân tích',
    }
  );
}

function failureAction(state: AnalysisState): string {
  if (state.outdated) return 'Lưu lộ trình hiện tại và chạy một phân tích mới.';
  if (state.failure?.retryable === true || state.retryable === true) {
    return 'Bạn có thể thử phân tích lại. Kết quả cũ, nếu có, vẫn được giữ nguyên.';
  }
  if (state.failure?.code === 'WEATHER_FORECAST_TIME_UNSUPPORTED') {
    return 'Chọn thời gian bay nằm trong khoảng dự báo được hỗ trợ, lưu kế hoạch rồi phân tích lại.';
  }
  if (state.failure?.code === 'WEATHER_MINIMUM_COVERAGE_NOT_MET') {
    return 'Kiểm tra thời gian bay và lộ trình, sau đó chạy một phân tích mới.';
  }
  return 'Kiểm tra dữ liệu kế hoạch đã lưu trước khi chạy một phân tích mới.';
}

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
  const canRetry =
    state?.status === 'FAILED' &&
    (state.retryable === true || state.failure?.retryable === true) &&
    !state.outdated;
  const stage = state === null ? null : getStagePresentation(state.progressStage);

  return (
    <section aria-labelledby="analysis-status-heading" className="min-w-0 space-y-5">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:gap-6">
        <div className="min-w-0">
          <h4 className="text-base font-semibold" id="analysis-status-heading">
            Trạng thái phân tích
          </h4>
          <p className="mt-1 text-sm text-muted-foreground">
            Phân tích sử dụng lộ trình đã lưu mới nhất. Hãy lưu thay đổi cục bộ trước khi bắt đầu.
          </p>
        </div>
        <button
          className="motion-action inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60 max-sm:w-full max-sm:justify-center"
          disabled={!canAnalyze || submission.isPending || retry.isPending}
          onClick={() => void submission.mutateAsync().catch(() => undefined)}
          type="button"
        >
          {submission.isPending ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : null}
          Bắt đầu phân tích
        </button>
      </div>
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
      {state === null || stage === null ? null : (
        <div className="min-w-0 space-y-4" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            <StatusBadge presentation={getAnalysisStatusPresentation(state.status)} size="md" />
            {progress.connection === 'POLLING' ? (
              <p className="text-sm text-muted-foreground">
                Mất kết nối cập nhật trực tiếp. Đang đồng bộ trạng thái…
              </p>
            ) : null}
          </div>
          {state.status === 'FAILED' ? (
            <div
              className="w-full rounded-md border border-destructive/40 bg-destructive/5 p-5"
              role="alert"
            >
              <div className="flex items-start gap-3">
                <CircleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-destructive"
                />
                <div className="min-w-0">
                  <h5 className="text-lg font-semibold">Phân tích chưa hoàn tất</h5>
                  <p className="mt-2 text-sm">
                    {state.failure === null
                      ? 'Không thể hoàn tất phân tích tại thời điểm này.'
                      : getAnalysisFailureMessage(state.failure.code)}
                  </p>
                  <div className="mt-4 rounded-md bg-background/70 border p-3 text-sm">
                    <p className="font-medium">Bước tiếp theo</p>
                    <p className="mt-1 text-muted-foreground">{failureAction(state)}</p>
                  </div>
                  {state.failure?.stage === undefined ? null : (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Dừng tại: {getStagePresentation(state.failure.stage).title}.
                    </p>
                  )}
                  {canRetry ? (
                    <button
                      className="motion-action mt-4 inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 max-sm:w-full max-sm:justify-center"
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
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-md border bg-muted/20 p-5" role="status">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h5 className="font-semibold">{stage.title}</h5>
                  <p className="mt-1 text-sm text-muted-foreground">{stage.description}</p>
                </div>
                <p className="text-2xl font-semibold tabular-nums">{state.progressPercent}%</p>
              </div>
              <progress
                aria-label={`Tiến trình phân tích ${state.progressPercent}%`}
                className="h-2 w-full"
                max="100"
                value={state.progressPercent}
              />
            </div>
          )}
          {state.outdated ? (
            <p className="text-sm text-warning">
              Đã lỗi thời: kết quả này dùng phiên bản lộ trình {state.routeVersion}.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
