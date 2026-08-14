'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { getReportReasonLabel } from '@web/features/flight-plan-templates/report-reason-presentation';

import { adminKeys, getAdminErrorMessage, getAdminTemplateReport } from '../api/admin-api';
import { buttonClass, ErrorState, formatDate, StatusBadge } from './admin-ui';

export function AdminTemplateModerationDetailPage({ reportId }: Readonly<{ reportId: string }>) {
  const { request } = useAuth();
  const report = useQuery({
    queryFn: () => getAdminTemplateReport(request, reportId),
    queryKey: adminKeys.templateModerationReport(reportId),
  });
  if (report.isLoading) return <DetailSkeleton label="Đang tải báo cáo" />;
  if (report.isError || report.data === undefined)
    return (
      <ErrorState
        message={getAdminErrorMessage(report.error)}
        retry={() => void report.refetch()}
      />
    );
  const item = report.data;
  return (
    <section className="mx-auto max-w-4xl space-y-5" aria-labelledby="report-detail-heading">
      <Link className={buttonClass} href="/admin/flight-plan-template-moderation">
        <ArrowLeft aria-hidden="true" className="size-4" /> Hàng đợi
      </Link>
      <div>
        <p className="text-sm font-medium text-muted-foreground">Chi tiết báo cáo</p>
        <h1 className="text-2xl font-semibold" id="report-detail-heading">
          {item.targetName ?? 'Nội dung không còn khả dụng'}
        </h1>
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusBadge status={item.status} />
        {item.targetStatus === null ? null : <StatusBadge status={item.targetStatus} />}
      </div>
      <dl className="grid gap-4 border-y py-5 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">Người báo cáo</dt>
          <dd>
            {item.reporter.displayName} (ID {item.reporter.id})
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Thời điểm</dt>
          <dd>{formatDate(item.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Lý do</dt>
          <dd>{getReportReasonLabel(item.reason)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Nội dung đã thay đổi</dt>
          <dd>{item.targetChanged ? 'Có' : 'Không'}</dd>
        </div>
      </dl>
      <div>
        <h2 className="font-semibold">Chi tiết từ người báo cáo</h2>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
          {item.details ?? 'Không có chi tiết bổ sung.'}
        </p>
      </div>
      {item.resolutionReason === null ? null : (
        <div>
          <h2 className="font-semibold">Kết quả xử lý</h2>
          <p className="mt-2 text-sm">{item.resolutionReason}</p>
          {item.moderatorNote === null ? null : (
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {item.moderatorNote}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
