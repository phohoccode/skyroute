'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';

import { adminKeys, getAuditLog } from '@web/features/admin/api/admin-api';
import { buttonClass, formatDate } from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { getKnownStatusLabel, getStatusLabel } from '@web/content/vi/common';
import { getAuditFieldLabel } from '@web/features/admin/presentation/admin-code-presentations';
import { StatusBadge } from '@web/components/status/status-badge';
import { getRolePresentation } from '@web/components/status/access-status-presentations';
import {
  getAuditResultPresentation,
  getUserStatusPresentation,
} from '@web/features/admin/status/admin-status-presentations';

const entityRoutes: Readonly<Record<string, string>> = {
  DRONE_MODEL: '/admin/drone-models',
  RESTRICTED_ZONE: '/admin/restricted-zones',
  SAFETY_RULE: '/admin/safety-rules',
  SAFETY_RULE_SET: '/admin/safety-rules',
  USER: '/admin/users',
};

function displayValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') {
    const label = getKnownStatusLabel(value);
    if (label !== null) return label;
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  const serialized = JSON.stringify(value);
  return serialized.length > 500 ? `${serialized.slice(0, 500)}…` : serialized;
}

export function AdminAuditDetailPage({ auditId }: Readonly<{ auditId: string }>) {
  const { request, state } = useAuth();
  const audit = useQuery({
    queryFn: () => getAuditLog(request, auditId),
    queryKey: adminKeys.audit(auditId),
  });
  if (state.status !== 'authenticated') return null;
  if (audit.isPending) return <DetailSkeleton label="Đang tải sự kiện kiểm toán" />;
  if (audit.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={audit.error}
        onRetry={() => void audit.refetch()}
        resourceName="sự kiện kiểm toán"
      />
    );
  const item = audit.data;
  const entityRoute = entityRoutes[item.entityType];
  return (
    <article>
      <Link className={buttonClass} href="/admin/audit">
        <ArrowLeft aria-hidden="true" className="size-4" /> Nhật ký kiểm toán
      </Link>
      <div className="mt-5">
        <p className="text-sm font-medium text-muted-foreground">Sự kiện kiểm toán #{item.id}</p>
        <h1 className="text-2xl font-semibold">{getStatusLabel(item.action)}</h1>
      </div>
      {item.redaction.applied ? (
        <p
          className="mt-4 border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950"
          role="status"
        >
          Các giá trị cũ nhạy cảm đã được che khi đọc sự kiện này.
        </p>
      ) : null}
      {item.snapshots.before.isTruncated || item.snapshots.after.isTruncated ? (
        <p className="mt-4 border-l-4 border-amber-500 p-3 text-sm" role="status">
          Một hoặc nhiều bản ghi trước và sau được lưu ở dạng rút gọn.
        </p>
      ) : null}
      <section aria-labelledby="event-summary" className="mt-6 border-y py-5">
        <h2 className="font-semibold" id="event-summary">
          Tóm tắt sự kiện
        </h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Thời điểm</dt>
            <dd title={item.occurredAt}>{formatDate(item.occurredAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Người thực hiện</dt>
            <dd className="space-y-1">
              <span className="block break-all">{item.actor.identifier}</span>
              <span className="flex flex-wrap gap-1">
                <StatusBadge presentation={getRolePresentation(item.actor.role)} />
                <StatusBadge presentation={getUserStatusPresentation(item.actor.status)} />
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Kết quả</dt>
            <dd className="mt-1">
              <StatusBadge presentation={getAuditResultPresentation(item.result)} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Đối tượng</dt>
            <dd>
              {entityRoute ? (
                <Link className="underline" href={`${entityRoute}/${item.entityId}`}>
                  {getStatusLabel(item.entityType)} #{item.entityId}
                </Link>
              ) : (
                `${getStatusLabel(item.entityType)} #${item.entityId}`
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Yêu cầu</dt>
            <dd>
              {item.method ?? 'Chưa xác định'} {item.path ?? 'Đường dẫn chưa xác định'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">ID yêu cầu</dt>
            <dd className="break-all">
              {item.requestId ? (
                <Link
                  className="underline"
                  href={`/admin/audit?requestId=${encodeURIComponent(item.requestId)}`}
                >
                  {item.requestId}
                </Link>
              ) : (
                'Không được ghi nhận'
              )}
            </dd>
          </div>
        </dl>
      </section>
      <section aria-labelledby="audit-diff" className="mt-7">
        <h2 className="text-lg font-semibold" id="audit-diff">
          Trước và sau
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {item.changedFields.length
            ? `Trường đã ghi nhận: ${item.changedFields.map(getAuditFieldLabel).join(', ')}`
            : 'Không ghi nhận trường nào thay đổi.'}
        </p>
        {item.diff.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Không có khác biệt cấu trúc.</p>
        ) : (
          <div className="mt-4 overflow-x-auto border-y">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="p-3">Trường</th>
                  <th className="p-3">Trước</th>
                  <th className="p-3">Sau</th>
                  <th className="p-3">Thay đổi</th>
                </tr>
              </thead>
              <tbody>
                {item.diff.map((diff) => (
                  <tr className="border-b align-top" key={diff.path}>
                    <th className="p-3 font-medium">
                      <span>
                        {getAuditFieldLabel(diff.path.split('.').at(-1) ?? diff.displayLabel)}
                      </span>
                    </th>
                    <td className="max-w-80 whitespace-pre-wrap break-all p-3">
                      {displayValue(diff.before)}
                    </td>
                    <td className="max-w-80 whitespace-pre-wrap break-all p-3">
                      {displayValue(diff.after)}
                    </td>
                    <td className="p-3">
                      {getStatusLabel(diff.changeType)}
                      {diff.redacted ? ' · Đã ẩn' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-labelledby="sanitized-snapshots" className="mt-7">
        <h2 className="text-lg font-semibold" id="sanitized-snapshots">
          Dữ liệu trước và sau đã ẩn thông tin nhạy cảm
        </h2>
        <details className="mt-3 border-y py-3">
          <summary className="cursor-pointer text-sm font-medium">Xem JSON đã làm sạch</summary>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Trước</h3>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all bg-muted p-3 text-xs">
                {JSON.stringify(item.before, null, 2)}
              </pre>
            </div>
            <div>
              <h3 className="text-sm font-medium">Sau</h3>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all bg-muted p-3 text-xs">
                {JSON.stringify(item.after, null, 2)}
              </pre>
            </div>
          </div>
        </details>
      </section>
    </article>
  );
}
