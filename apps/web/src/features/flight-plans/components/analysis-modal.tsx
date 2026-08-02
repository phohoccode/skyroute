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
import { buttonStyles } from '@web/components/ui/button';
import { analysisEligibilityMessage, type AnalysisEligibility } from '../analysis-eligibility';
import type { AnalysisFailurePresentation } from '../analysis-failure-presentation';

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
              Đóng bảng rồi mở lại để tải kết quả mới nhất. Quá trình phân tích vẫn tiếp tục.
            </p>
            <button
              className={buttonStyles({ className: 'mt-4 px-4' })}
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
  analysisEligibility: AnalysisEligibility;
  analysisState: AnalysisState | null;
  children: ReactNode;
  failurePresentation: AnalysisFailurePresentation | null;
  flightPlanId: string | undefined;
  isFailureActionPending: boolean;
  isOpen: boolean;
  isSubmitting: boolean;
  onFailureAction(): void;
  onOpenChange(open: boolean): void;
  onStart(): void;
  planName: string;
  routeVersion: number | undefined;
}>;

const primaryButtonClassName = buttonStyles({ className: 'px-4', variant: 'primary' });
const secondaryButtonClassName = buttonStyles({ className: 'px-4' });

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
  analysisEligibility,
  analysisState,
  children,
  failurePresentation,
  flightPlanId,
  isFailureActionPending,
  isOpen,
  isSubmitting,
  onFailureAction,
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
                ? analysisEligibilityMessage(analysisEligibility)
                : `Trạng thái: ${getAnalysisStatusPresentation(analysisState.status).label}.`}
            </p>
          </div>
          <div className="flex w-full shrink-0 items-center gap-3 sm:w-auto">
            {analysisState === null ? null : (
              <StatusBadge presentation={getAnalysisStatusPresentation(analysisState.status)} />
            )}
            <DialogTrigger asChild>
              <button
                aria-disabled={!hasAnalysis && !analysisEligibility.eligible ? true : undefined}
                className={primaryButtonClassName}
                data-analysis-eligibility={
                  analysisEligibility.eligible ? 'ELIGIBLE' : analysisEligibility.reason
                }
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
            trình {analysisState?.routeVersion ?? routeVersion ?? 'chưa xác định'}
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
              disabled={!analysisEligibility.eligible || isSubmitting}
              onClick={onStart}
              type="button"
            >
              {isSubmitting ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              Phân tích lại
            </button>
          ) : null}
          {analysisState?.status === 'FAILED' && failurePresentation?.actionLabel !== null ? (
            <button
              className={primaryButtonClassName}
              disabled={isFailureActionPending}
              onClick={onFailureAction}
              type="button"
            >
              {isFailureActionPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {isFailureActionPending
                ? 'Đang bắt đầu phân tích…'
                : failurePresentation?.actionLabel}
            </button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
