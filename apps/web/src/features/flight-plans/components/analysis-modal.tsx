'use client';

import { CircleAlert, FileText, LoaderCircle, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { Component, useRef, type ReactNode } from 'react';

import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@web/components/ui/dialog';
import { StatusBadge } from '@web/components/status/status-badge';
import { getAnalysisStatusPresentation } from '../status-presentations';
import type { AnalysisState } from '../api/analysis-api';

type AnalysisContentBoundaryProps = Readonly<{ children: ReactNode }>;
type AnalysisContentBoundaryState = Readonly<{ failed: boolean }>;

class AnalysisContentBoundary extends Component<
  AnalysisContentBoundaryProps,
  AnalysisContentBoundaryState
> {
  public override state: AnalysisContentBoundaryState = { failed: false };

  public static getDerivedStateFromError(): AnalysisContentBoundaryState {
    return { failed: true };
  }

  public override componentDidCatch(): void {
    // The boundary keeps the close action available without exposing runtime details to users.
  }

  public override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 p-5" role="alert">
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div>
            <h3 className="font-semibold">Không thể hiển thị bảng phân tích</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Đóng bảng này rồi mở lại để tải trạng thái mới nhất. Tác vụ đang chạy không bị hủy.
            </p>
            <button
              className="motion-action mt-4 inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium"
              onClick={() => this.setState({ failed: false })}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Thử hiển thị lại
            </button>
          </div>
        </div>
      </div>
    );
  }
}

type AnalysisModalProps = Readonly<{
  analysisId: string | null;
  analysisState: AnalysisState | null;
  canAnalyze: boolean;
  children: ReactNode;
  flightPlanId: string | undefined;
  isOpen: boolean;
  isRouteDirty: boolean;
  isSubmitting: boolean;
  onOpenChange(open: boolean): void;
  onStart(): void;
  planName: string;
  routeVersion: number | undefined;
}>;

const primaryButtonClassName =
  'motion-action inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'motion-action inline-flex min-h-11 items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

function triggerLabel(
  analysisId: string | null,
  analysisState: AnalysisState | null,
  isSubmitting: boolean,
): 'Bắt đầu phân tích' | 'Xem kết quả' | 'Xem tiến độ' {
  if (analysisState?.status === 'COMPLETED' || analysisState?.status === 'FAILED') {
    return 'Xem kết quả';
  }
  if (
    isSubmitting ||
    analysisId !== null ||
    analysisState?.status === 'QUEUED' ||
    analysisState?.status === 'RUNNING'
  ) {
    return 'Xem tiến độ';
  }
  return 'Bắt đầu phân tích';
}

export function AnalysisModal({
  analysisId,
  analysisState,
  canAnalyze,
  children,
  flightPlanId,
  isOpen,
  isRouteDirty,
  isSubmitting,
  onOpenChange,
  onStart,
  planName,
  routeVersion,
}: AnalysisModalProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const hasAnalysis = analysisId !== null;
  const label = triggerLabel(analysisId, analysisState, isSubmitting);
  const completed = analysisState?.status === 'COMPLETED';

  return (
    <Dialog onOpenChange={onOpenChange} open={isOpen}>
      <section aria-labelledby="analysis-summary-heading" className="border bg-card p-4">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h3 className="font-semibold" id="analysis-summary-heading">
              Phân tích chuyến bay
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {analysisState === null
                ? 'Kiểm tra lộ trình đã lưu với dữ liệu pin, thời tiết, địa hình và quy tắc an toàn.'
                : `Trạng thái mới nhất: ${getAnalysisStatusPresentation(analysisState.status).label}.`}
            </p>
          </div>
          <div className="flex w-full shrink-0 items-center gap-3 sm:w-auto">
            {analysisState === null ? null : (
              <StatusBadge presentation={getAnalysisStatusPresentation(analysisState.status)} />
            )}
            <DialogTrigger asChild>
              <button
                className={primaryButtonClassName}
                onClick={() => {
                  if (!hasAnalysis && !isSubmitting) onStart();
                }}
                type="button"
              >
                {isSubmitting ? (
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                ) : null}
                {label}
              </button>
            </DialogTrigger>
          </div>
        </div>
      </section>

      <DialogContent
        closeLabel="Đóng bảng phân tích"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
        size="fullscreen"
      >
        <DialogHeader className="border-b">
          <DialogTitle ref={titleRef} tabIndex={-1}>
            Phân tích chuyến bay
          </DialogTitle>
          <DialogDescription>
            {planName.trim().length === 0 ? 'Kế hoạch bay chưa đặt tên' : planName} · Phiên bản lộ
            trình {routeVersion ?? 'chưa lưu'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="py-5">
          <AnalysisContentBoundary>{children}</AnalysisContentBoundary>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <button className={secondaryButtonClassName} type="button">
              Đóng
            </button>
          </DialogClose>
          {completed && flightPlanId !== undefined ? (
            <Link
              className={secondaryButtonClassName}
              href={`/flight-plans/${flightPlanId}/report`}
            >
              <FileText aria-hidden="true" className="size-4" />
              Xem báo cáo đầy đủ
            </Link>
          ) : null}
          {completed ? (
            <button
              className={primaryButtonClassName}
              disabled={!canAnalyze || isSubmitting || isRouteDirty}
              onClick={onStart}
              type="button"
            >
              {isSubmitting ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              Phân tích lại
            </button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
