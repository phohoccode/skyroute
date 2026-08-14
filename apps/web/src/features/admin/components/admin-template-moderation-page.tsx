'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { flightPlanTemplateQueryKeys } from '@web/features/flight-plan-templates/api/flight-plan-template-api';

import {
  adminKeys,
  dismissTemplateReport,
  getAdminErrorMessage,
  listAdminTemplateReports,
  moderateTemplateContent,
  type AdminTemplateReport,
  type Page,
} from '../api/admin-api';
import {
  AdminDialog,
  buttonClass,
  EmptyState,
  ErrorState,
  formatDate,
  inputClass,
  Pagination,
  primaryButtonClass,
  StatusBadge,
} from './admin-ui';

type Command = 'dismiss' | 'hide' | 'remove' | 'restore';

const reportReasons = [
  ['SPAM', 'Thư rác'],
  ['MISLEADING_INFORMATION', 'Thông tin gây hiểu nhầm'],
  ['PRIVACY', 'Quyền riêng tư'],
  ['INTELLECTUAL_PROPERTY', 'Sở hữu trí tuệ'],
  ['INAPPROPRIATE_CONTENT', 'Nội dung không phù hợp'],
  ['SAFETY_OR_LEGAL_MISREPRESENTATION', 'Sai lệch về an toàn hoặc pháp lý'],
  ['HARASSMENT_OR_ABUSE', 'Quấy rối hoặc lạm dụng'],
  ['PERSONAL_INFORMATION', 'Thông tin cá nhân'],
  ['OFF_TOPIC', 'Không liên quan'],
  ['OTHER', 'Lý do khác'],
] as const;

export function AdminTemplateModerationPage() {
  const { request } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const page = Math.max(1, Number(searchParams.get('page') ?? 1));
  const status = searchParams.get('status') ?? 'OPEN';
  const targetType = searchParams.get('targetType') ?? '';
  const reasonFilter = searchParams.get('reason') ?? '';
  const [pending, setPending] = useState<{ command: Command; report: AdminTemplateReport } | null>(
    null,
  );
  const [reason, setReason] = useState('Nội dung vi phạm tiêu chuẩn cộng đồng SkyRoute.');
  const [note, setNote] = useState('');
  const query = new URLSearchParams({
    page: String(page),
    pageSize: '25',
    ...(status ? { status } : {}),
    ...(targetType ? { targetType } : {}),
    ...(reasonFilter ? { reason: reasonFilter } : {}),
  }).toString();
  const reports = useQuery<Page<AdminTemplateReport> & Readonly<{ totalPages: number }>>({
    placeholderData: (previous) => previous,
    queryFn: ({ signal }) => listAdminTemplateReports(request, query, signal),
    queryKey: adminKeys.templateModerationList(query),
  });
  const mutation = useMutation({
    mutationFn: async ({ command, report }: { command: Command; report: AdminTemplateReport }) => {
      if (command === 'dismiss') return dismissTemplateReport(request, report.id, reason, note);
      return moderateTemplateContent(request, report, command, reason, note);
    },
    onSuccess: async () => {
      setPending(null);
      setNote('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.templateModeration() }),
        queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.all }),
      ]);
    },
  });
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.set('page', '1');
    router.replace(`/admin/flight-plan-template-moderation?${next.toString()}`);
  };
  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set('page', String(nextPage));
    router.replace(`/admin/flight-plan-template-moderation?${next.toString()}`);
  };

  return (
    <section aria-labelledby="moderation-heading">
      <p className="text-sm font-medium text-muted-foreground">Quản trị cộng đồng</p>
      <h1 className="text-2xl font-semibold" id="moderation-heading">
        Báo cáo mẫu kế hoạch
      </h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Báo cáo là tín hiệu để xem xét. Chỉ hành động xác nhận bên dưới mới thay đổi khả năng hiển
        thị.
      </p>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <label>
          <span className="mb-1 block text-sm font-medium">Trạng thái báo cáo</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('status', event.target.value)}
            value={status}
          >
            <option value="">Tất cả</option>
            <option value="OPEN">Đang mở</option>
            <option value="RESOLVED">Đã xử lý</option>
            <option value="DISMISSED">Đã bỏ qua</option>
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium">Loại nội dung</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('targetType', event.target.value)}
            value={targetType}
          >
            <option value="">Tất cả</option>
            <option value="TEMPLATE">Mẫu kế hoạch</option>
            <option value="REVIEW">Nhận xét</option>
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium">Mã lý do</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('reason', event.target.value)}
            value={reasonFilter}
          >
            <option value="">Tất cả</option>
            {reportReasons.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-6">
        {reports.isLoading ? (
          <CollectionSkeleton label="Đang tải hàng đợi báo cáo" />
        ) : reports.isError ? (
          <ErrorState
            message={getAdminErrorMessage(reports.error)}
            retry={() => void reports.refetch()}
          />
        ) : reports.data?.items.length === 0 ? (
          <EmptyState>Không có báo cáo phù hợp.</EmptyState>
        ) : (
          <div className="divide-y border-y">
            {reports.data?.items.map((report) => (
              <article className="space-y-3 py-4" key={report.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={report.status} />
                      {report.targetStatus === null ? null : (
                        <StatusBadge status={report.targetStatus} />
                      )}
                      <span className="text-sm font-medium">
                        {report.targetType === 'TEMPLATE' ? 'Mẫu kế hoạch' : 'Nhận xét'}
                      </span>
                    </div>
                    <h2 className="mt-2 font-semibold break-words">
                      {report.targetName ?? 'Nội dung không còn khả dụng'}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {report.reason} · {report.openReportCount} báo cáo đang mở ·{' '}
                      {formatDate(report.createdAt)}
                    </p>
                    {report.targetChanged ? (
                      <p className="mt-1 text-sm text-warning-foreground">
                        <ShieldAlert aria-hidden="true" className="mr-1 inline size-4" />
                        Nội dung đã thay đổi sau khi được báo cáo.
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      className={buttonClass}
                      href={`/admin/flight-plan-template-moderation/${report.id}`}
                    >
                      <Eye aria-hidden="true" className="size-4" /> Xem
                    </Link>
                    {report.status !== 'OPEN' ? null : (
                      <button
                        className={buttonClass}
                        onClick={() => setPending({ command: 'dismiss', report })}
                      >
                        Bỏ qua
                      </button>
                    )}
                    {!report.targetAvailable ||
                    report.targetUpdatedAt === null ? null : report.status === 'OPEN' &&
                      (report.targetStatus === 'PUBLISHED' || report.targetStatus === 'VISIBLE') ? (
                      <button
                        className={primaryButtonClass}
                        onClick={() => setPending({ command: 'hide', report })}
                      >
                        Ẩn nội dung
                      </button>
                    ) : report.targetStatus === 'HIDDEN' || report.targetStatus === 'REMOVED' ? (
                      <button
                        className={primaryButtonClass}
                        onClick={() => setPending({ command: 'restore', report })}
                      >
                        Khôi phục
                      </button>
                    ) : null}
                    {report.status !== 'OPEN' ||
                    report.targetType !== 'REVIEW' ||
                    report.targetStatus === 'REMOVED' ||
                    report.targetUpdatedAt === null ? null : (
                      <button
                        className={buttonClass}
                        onClick={() => setPending({ command: 'remove', report })}
                      >
                        Gỡ nhận xét
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <Pagination page={page} pageSize={25} setPage={setPage} total={reports.data?.total ?? 0} />

      {pending === null ? null : (
        <AdminDialog
          close={() => !mutation.isPending && setPending(null)}
          description="Hành động được ghi vào nhật ký kiểm toán. Ghi chú chỉ hiển thị cho quản trị viên."
          footer={
            <>
              <button
                className={buttonClass}
                disabled={mutation.isPending}
                onClick={() => setPending(null)}
              >
                Hủy
              </button>
              <button
                className={primaryButtonClass}
                disabled={mutation.isPending || reason.trim().length === 0}
                onClick={() => mutation.mutate(pending)}
              >
                {mutation.isPending ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </>
          }
          pending={mutation.isPending}
          title="Xác nhận quyết định kiểm duyệt"
        >
          <div className="space-y-4">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Lý do quyết định</span>
              <input
                className={inputClass}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                value={reason}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Ghi chú nội bộ</span>
              <textarea
                className={inputClass}
                maxLength={1000}
                onChange={(event) => setNote(event.target.value)}
                rows={4}
                value={note}
              />
            </label>
            {mutation.isError ? (
              <p className="text-sm text-destructive" role="alert">
                {getAdminErrorMessage(mutation.error)}
              </p>
            ) : null}
          </div>
        </AdminDialog>
      )}
    </section>
  );
}
