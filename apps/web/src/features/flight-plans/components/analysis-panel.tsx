'use client';

import { CircleAlert, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { StatusBadge } from '@web/components/status/status-badge';
import { getAnalysisStatusPresentation } from '@web/features/flight-plans/status-presentations';
import { ApiClientError } from '@web/features/auth/api/api-client';
import type { AnalysisState } from '../api/analysis-api';
import type { AnalysisEligibility } from '../analysis-eligibility';
import type { AnalysisFailurePresentation } from '../analysis-failure-presentation';

type AnalysisPanelProps = Readonly<{
  analysisId: string | null;
  analysisEligibility: AnalysisEligibility;
  connection: 'POLLING' | 'STREAMING' | null;
  failurePresentation: AnalysisFailurePresentation | null;
  isFailureActionPending: boolean;
  isLongQueued: boolean;
  isSubmitting: boolean;
  onFailureAction(): void;
  onRefresh(): void;
  onSubmit(): void;
  retryError: unknown | null;
  state: AnalysisState | null;
  submissionError: unknown | null;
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
    description: 'Hệ thống đang tiếp nhận yêu cầu phân tích…',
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
    description: 'Đang kiểm tra kế hoạch đã lưu.',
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

export function AnalysisPanel({
  analysisId,
  analysisEligibility,
  connection,
  failurePresentation,
  isFailureActionPending,
  isLongQueued,
  isSubmitting,
  onFailureAction,
  onRefresh,
  onSubmit,
  retryError,
  state,
  submissionError,
}: AnalysisPanelProps) {
  const actionErrorHeadingRef = useRef<HTMLParagraphElement>(null);
  const stage = state === null ? null : getStagePresentation(state.progressStage);
  const queueUnavailable =
    submissionError instanceof ApiClientError &&
    submissionError.options.code === 'ANALYSIS_QUEUE_UNAVAILABLE';

  useEffect(() => {
    if (retryError !== null) actionErrorHeadingRef.current?.focus({ preventScroll: true });
  }, [retryError]);

  return (
    <section
      aria-busy={isFailureActionPending || isSubmitting}
      aria-labelledby="analysis-status-heading"
      className="min-w-0 space-y-5"
    >
      <div>
        <h3 className="text-base font-semibold" id="analysis-status-heading">
          Trạng thái phân tích
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Phân tích dùng lộ trình bạn đã lưu gần nhất. Bạn có thể đóng bảng; quá trình phân tích vẫn
          tiếp tục.
        </p>
      </div>

      {!analysisEligibility.eligible && state?.status !== 'FAILED' ? (
        <p
          className="rounded-md border border-warning/40 bg-warning/5 p-4 text-sm text-warning"
          role="status"
        >
          {analysisEligibility.message}
        </p>
      ) : null}

      {isSubmitting ? (
        <div
          aria-live="polite"
          className="flex items-center gap-3 rounded-md border p-4"
          role="status"
        >
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
          <div>
            <p className="font-medium">Đang gửi yêu cầu phân tích</p>
            <p className="text-sm text-muted-foreground">
              Không chỉnh sửa lộ trình trong giây lát.
            </p>
          </div>
        </div>
      ) : null}

      {submissionError !== null || retryError !== null ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4" role="alert">
          <p className="font-medium" ref={actionErrorHeadingRef} tabIndex={-1}>
            {queueUnavailable
              ? 'Dịch vụ phân tích hiện chưa sẵn sàng'
              : 'Không thể bắt đầu phân tích'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {queueUnavailable
              ? 'Kế hoạch của bạn vẫn được giữ nguyên. Hãy thử lại sau ít phút.'
              : 'Hãy kiểm tra kết nối và thử lại sau ít phút.'}
          </p>
          {submissionError === null ? null : (
            <button
              className="motion-action mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSubmitting}
              onClick={onSubmit}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Thử lại
            </button>
          )}
        </div>
      ) : null}

      {analysisId !== null && !isSubmitting && state === null ? (
        <div
          aria-live="polite"
          className="flex items-center gap-3 rounded-md border p-4"
          role="status"
        >
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
          <p className="text-sm">Đang kiểm tra trạng thái phân tích…</p>
        </div>
      ) : null}

      {state === null || stage === null ? null : (
        <div className="min-w-0 space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <StatusBadge presentation={getAnalysisStatusPresentation(state.status)} size="md" />
            {connection === 'POLLING' ? (
              <p className="text-sm text-muted-foreground" role="status">
                Không nhận được cập nhật trực tiếp. SkyRoute đang kiểm tra định kỳ…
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
                  <h4 className="text-lg font-semibold">
                    {failurePresentation?.title ?? 'Phân tích chưa hoàn tất'}
                  </h4>
                  <p className="mt-2 text-sm">
                    {failurePresentation?.description ??
                      'Không thể hoàn tất phân tích tại thời điểm này.'}
                  </p>
                  <div className="mt-4 rounded-md border bg-background/70 p-3 text-sm">
                    <p className="font-medium">Bạn có thể làm gì tiếp theo?</p>
                    <p className="mt-1 text-muted-foreground">
                      {failurePresentation?.nextAction ??
                        'Kiểm tra lại kế hoạch trước khi phân tích lại.'}
                    </p>
                  </div>
                  {state.failure?.stage === undefined ? null : (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Dừng tại: {getStagePresentation(state.failure.stage).title}.
                    </p>
                  )}
                  {failurePresentation?.actionLabel === null ||
                  failurePresentation === null ? null : (
                    <button
                      className="motion-action mt-4 inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 max-sm:w-full max-sm:justify-center"
                      disabled={isFailureActionPending}
                      onClick={onFailureAction}
                      type="button"
                    >
                      {isFailureActionPending ? (
                        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                      ) : failurePresentation.retryMode === 'retry-now' ||
                        failurePresentation.retryMode === 'save-and-retry' ? (
                        <RefreshCw aria-hidden="true" className="size-4" />
                      ) : null}
                      {isFailureActionPending
                        ? 'Đang bắt đầu phân tích…'
                        : failurePresentation.actionLabel}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : state.status === 'COMPLETED' ? (
            <div className="rounded-md border bg-muted/20 p-5" role="status">
              <h4 className="font-semibold">Phân tích đã hoàn tất</h4>
              <p className="mt-1 text-sm text-muted-foreground">
                Xem tổng quan lộ trình và từng nhóm kết quả ở bên dưới. Báo cáo đầy đủ có thông tin
                nguồn và phiên bản dữ liệu.
              </p>
            </div>
          ) : (
            <div className="space-y-4" role="status">
              {state.status === 'QUEUED' && isLongQueued ? (
                <div className="rounded-md border border-warning/40 bg-warning/5 p-4">
                  <p className="font-medium">Phân tích đang chờ lâu hơn bình thường.</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Bạn có thể kiểm tra lại trạng thái hoặc đóng bảng và tiếp tục theo dõi sau.
                  </p>
                  <button
                    className="motion-action mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium"
                    onClick={onRefresh}
                    type="button"
                  >
                    <RefreshCw aria-hidden="true" className="size-4" />
                    Kiểm tra lại trạng thái
                  </button>
                </div>
              ) : null}
              <div className="space-y-3 rounded-md border bg-muted/20 p-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h4 className="font-semibold">{stage.title}</h4>
                    <p className="mt-1 text-sm text-muted-foreground">{stage.description}</p>
                  </div>
                  <p className="text-2xl font-semibold tabular-nums">{state.progressPercent}%</p>
                </div>
                <progress
                  aria-label={`Tiến trình phân tích ${state.progressPercent}%`}
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={state.progressPercent}
                  className="h-2 w-full"
                  max="100"
                  value={state.progressPercent}
                />
              </div>
            </div>
          )}
          {state.outdated ? (
            <p className="text-sm text-warning">
              Kết quả này được tạo từ phiên bản lộ trình {state.routeVersion}; kế hoạch đã lưu hiện
              dùng phiên bản khác.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
