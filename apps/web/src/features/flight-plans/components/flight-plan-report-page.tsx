'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, MapPin, Pencil, Printer } from 'lucide-react';
import Link from 'next/link';

import {
  flightPlanQueryKeys,
  getFlightPlanReport,
  markFlightPlanReady,
} from '../api/flight-plan-api';
import { getFindingActionHref } from '../report-actions';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { getStatusLabel } from '@web/content/vi/common';
import { getFindingMessage, getFindingRecommendation } from '@web/content/vi/domain-messages';
import { formatUiDateTime } from '@web/lib/date-time';
import { StatusBadge } from '@web/components/status/status-badge';
import { getFreshnessStatusPresentation } from '@web/components/status/data-status-presentations';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import {
  getAnalysisProviderLabel,
  getReadyEligibilityReasonMessage,
  getReportDisclaimerMessage,
} from '@web/features/flight-plans/analysis-presentations';
import {
  getReportApplicabilityPresentation,
  getSafetyStatusPresentation,
} from '@web/features/flight-plans/status-presentations';

function formatDate(value: string | null): string {
  return formatUiDateTime(value);
}

export function FlightPlanReportPage({ planId }: Readonly<{ planId: string }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const reportQuery = useQuery({
    queryFn: () => getFlightPlanReport(request, planId),
    queryKey: [...flightPlanQueryKeys.detail(planId), 'report'],
  });
  const readyMutation = useMutation({
    mutationFn: () => {
      const report = reportQuery.data;
      if (report?.analysis === null || report === undefined) {
        throw new Error('ANALYSIS_REQUIRED');
      }
      return markFlightPlanReady(request, planId, {
        analysisId: report.analysis.id,
        expectedRouteVersion: report.plan.routeVersion,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: flightPlanQueryKeys.detail(planId) });
      await queryClient.invalidateQueries({
        queryKey: [...flightPlanQueryKeys.detail(planId), 'report'],
      });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
  });

  if (reportQuery.isLoading) return <DetailSkeleton label="Đang tải báo cáo an toàn" withMap />;
  if (reportQuery.isError || reportQuery.data === undefined) {
    return (
      <QueryErrorState
        error={reportQuery.error ?? new Error('Thiếu dữ liệu báo cáo')}
        onRetry={() => void reportQuery.refetch()}
        resourceName="báo cáo kế hoạch bay"
      />
    );
  }
  const report = reportQuery.data;
  const canMarkReady = report.analysis !== null && report.readyEligibility.eligible;

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 print:max-w-none print:p-0">
      <header className="border-b pb-5 print:border-black">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Báo cáo an toàn kế hoạch bay</p>
            <h1 className="text-2xl font-semibold">{report.plan.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {report.plan.userDroneName} / {report.plan.batteryName} /{' '}
              {formatDate(report.plan.scheduledAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <Link
              className="inline-flex min-h-11 min-w-11 items-center border px-3 text-sm"
              href={`/flight-plans/${planId}`}
            >
              <Pencil aria-hidden="true" className="size-4" />
              Chỉnh sửa kế hoạch
            </Link>
            <button
              className="inline-flex min-h-11 min-w-11 items-center gap-2 border px-3 text-sm"
              onClick={() => window.print()}
              type="button"
            >
              <Printer aria-hidden="true" className="size-4" /> In
            </button>
            <button
              className="motion-action inline-flex min-h-11 min-w-11 items-center gap-2 bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-60"
              disabled={!canMarkReady || readyMutation.isPending}
              onClick={() => void readyMutation.mutate()}
              type="button"
            >
              <CheckCircle2 aria-hidden="true" className="size-4" /> Đánh dấu sẵn sàng
            </button>
          </div>
        </div>
        {readyMutation.isError ? (
          <p className="mt-3 flex gap-2 text-sm text-destructive" role="alert">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            Không thể đánh dấu kế hoạch là sẵn sàng. Hãy làm mới báo cáo và xử lý các điều kiện được
            liệt kê.
          </p>
        ) : null}
      </header>
      <section aria-labelledby="safety-status" className="border p-5">
        <h2 className="font-semibold" id="safety-status">
          Trạng thái an toàn
        </h2>
        {report.analysis === null ? (
          <p className="mt-2 text-sm">Chưa có phân tích hoàn thành.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div>
              <span className="block text-sm text-muted-foreground">Trạng thái</span>
              <span className="mt-1 block">
                <StatusBadge
                  presentation={getSafetyStatusPresentation(report.analysis.safetyStatus)}
                  size="md"
                />
              </span>
            </div>
            <p>
              <span className="block text-sm text-muted-foreground">Điểm an toàn</span>
              <strong>{report.analysis.safetyScore ?? 'Không khả dụng'}</strong>
            </p>
            <p>
              <span className="block text-sm text-muted-foreground">Mức tin cậy</span>
              <strong>
                {report.analysis.confidenceScore ?? 'Không khả dụng'}{' '}
                {report.analysis.confidenceLevel === null
                  ? ''
                  : `(${getStatusLabel(report.analysis.confidenceLevel)})`}
              </strong>
            </p>
            <div>
              <span className="block text-sm text-muted-foreground">Phân tích</span>
              <span className="mt-1 block">
                <StatusBadge
                  presentation={getReportApplicabilityPresentation(
                    report.analysis.isOutdated,
                    report.analysis.isLatestApplicable,
                  )}
                />
              </span>
            </div>
          </div>
        )}
        {!canMarkReady ? (
          <div className="mt-4 text-sm" role="status">
            <p>Kế hoạch chưa thể đánh dấu sẵn sàng vì:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {(report.readyEligibility.reasons.length === 0
                ? ['ANALYSIS_NOT_COMPLETED']
                : report.readyEligibility.reasons
              ).map((reason) => (
                <li key={reason}>{getReadyEligibilityReasonMessage(reason)}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
      <section aria-labelledby="findings" className="border p-5">
        <h2 className="font-semibold" id="findings">
          Phát hiện
        </h2>
        {report.findings.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Phân tích này không ghi nhận phát hiện nào.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {report.findings.map((finding, index) => {
              const href = getFindingActionHref(planId, finding);
              return (
                <li className="border p-4" key={`${finding.code}-${index}`}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        presentation={getSeverityPresentation(
                          finding.isBlocker ? 'BLOCKING' : finding.severity,
                        )}
                      />
                      <strong>{getFindingMessage(finding.code, finding.message)}</strong>
                    </div>
                    {href === null ? null : (
                      <Link
                        className="inline-flex min-h-11 items-center gap-2 text-sm underline print:hidden"
                        href={href}
                      >
                        <MapPin aria-hidden="true" className="size-4" />
                        Xem vị trí trên lộ trình
                      </Link>
                    )}
                  </div>
                  {finding.recommendation === null ? null : (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Bước tiếp theo:{' '}
                      {getFindingRecommendation(finding.code, finding.recommendation)}
                    </p>
                  )}
                  {finding.source === null ? null : (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Nguồn: {getAnalysisProviderLabel(finding.source)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section aria-labelledby="freshness" className="border p-5">
        <h2 className="font-semibold" id="freshness">
          Độ mới dữ liệu
        </h2>
        <dl className="mt-4 space-y-3 md:hidden">
          {report.providers.map((provider) => (
            <div className="border p-4" key={`${provider.type}-${provider.name}-mobile`}>
              <dt className="font-semibold">{getAnalysisProviderLabel(provider.name)}</dt>
              <dd className="mt-2 grid gap-2 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">Độ mới:</span>
                  <StatusBadge
                    presentation={getFreshnessStatusPresentation(provider.freshnessStatus)}
                  />
                </span>
                <span>
                  <span className="text-muted-foreground">Lấy lúc: </span>
                  {formatDate(provider.fetchedAt)}
                </span>
                <span>
                  <span className="text-muted-foreground">Hết hạn: </span>
                  {formatDate(provider.expiresAt)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 hidden md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2">Nguồn</th>
                <th className="p-2">Độ mới</th>
                <th className="p-2">Thời điểm lấy</th>
                <th className="p-2">Hết hạn</th>
              </tr>
            </thead>
            <tbody>
              {report.providers.map((provider) => (
                <tr className="border-b" key={`${provider.type}-${provider.name}`}>
                  <td className="p-2">{getAnalysisProviderLabel(provider.name)}</td>
                  <td className="p-2">
                    <StatusBadge
                      presentation={getFreshnessStatusPresentation(provider.freshnessStatus)}
                    />
                  </td>
                  <td className="p-2">{formatDate(provider.fetchedAt)}</td>
                  <td className="p-2">{formatDate(provider.expiresAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <footer className="space-y-1 border-t pt-4 text-xs text-muted-foreground">
        {report.disclaimers.map((disclaimer) => (
          <p key={disclaimer}>{getReportDisclaimerMessage(disclaimer)}</p>
        ))}
      </footer>
    </main>
  );
}
