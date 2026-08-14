'use client';

import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  getAdminOperations,
  getAdminErrorMessage,
  type ProviderComponentStatus,
} from '@web/features/admin/api/admin-api';
import { buttonClass, ErrorState, formatDate } from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { cn } from '@web/lib/utils';
import { getFreshnessStatusPresentation } from '@web/components/status/data-status-presentations';
import { StatusBadge } from '@web/components/status/status-badge';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import {
  getOperationalAlertDescription,
  getOperationalAlertTitle,
  getOperationsComponentLabel,
  getProviderComponentDescription,
  getQueueLabel,
  getReadinessMessage,
  getRunbookLabel,
  getRuntimeErrorTitle,
} from '@web/features/admin/presentation/admin-code-presentations';
import {
  getOperationalAlertStatePresentation,
  getProviderHealthPresentation,
  getReadinessHealthPresentation,
  getScannerHealthPresentation,
} from '@web/features/admin/status/admin-status-presentations';

function Status({ status }: Readonly<{ status: ProviderComponentStatus }>) {
  return <StatusBadge presentation={getProviderHealthPresentation(status)} />;
}

export function AdminProviderStatusPage() {
  const { request, state } = useAuth();
  const client = useQueryClient();
  const status = useQuery({
    queryFn: () => getAdminOperations(request),
    queryKey: adminKeys.operations(),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const refresh = useMutation({
    mutationFn: () => getAdminOperations(request, true),
    onSuccess: (data) => client.setQueryData(adminKeys.operations(), data),
  });
  if (state.status !== 'authenticated') return null;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Tổng quan vận hành</p>
          <h1 className="text-2xl font-semibold">Quản trị</h1>
        </div>
        <button
          className={buttonClass}
          disabled={refresh.isPending}
          onClick={() => refresh.mutate()}
          type="button"
        >
          <RefreshCw
            aria-hidden="true"
            className={cn('size-4', refresh.isPending && 'animate-spin')}
          />
          {refresh.isPending ? 'Đang làm mới...' : 'Làm mới trạng thái'}
        </button>
      </div>
      {status.isPending ? (
        <div className="grid min-h-48 place-items-center" role="status">
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
          <span className="sr-only">Đang tải dữ liệu kết nối</span>
        </div>
      ) : null}
      {status.isError ? (
        <ErrorState
          message={getAdminErrorMessage(status.error)}
          retry={() => void status.refetch()}
        />
      ) : null}
      {status.data ? (
        <>
          <div className="mt-5 flex items-center gap-3 border-y py-4">
            <span className="text-sm font-medium">Trạng thái chung</span>
            <StatusBadge
              presentation={getReadinessHealthPresentation(status.data.readiness.status)}
            />
            <span className="text-xs text-muted-foreground">
              Đã kiểm tra {formatDate(status.data.generatedAt)}
            </span>
          </div>
          <section className="border-b py-5" aria-labelledby="readiness-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold" id="readiness-heading">
                Mức sẵn sàng
              </h2>
              <StatusBadge
                presentation={getReadinessHealthPresentation(status.data.readiness.status)}
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {status.data.readiness.components.map((component) => (
                <div className="border-l-2 pl-3" key={component.key}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">
                      {getOperationsComponentLabel(component.key)}
                    </span>
                    <Status status={component.status} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {getReadinessMessage(component.code)}
                  </p>
                </div>
              ))}
            </div>
          </section>
          <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3">
            {status.data.providers.components.map((component) => (
              <article className="bg-background p-4" key={component.key}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold">
                    {component.scannerAssurance === 'TEST_SCANNER'
                      ? 'Bộ quét kiểm thử'
                      : getOperationsComponentLabel(component.key)}
                  </h2>
                  <StatusBadge
                    presentation={getScannerHealthPresentation(
                      component.scannerAssurance,
                      component.status,
                    )}
                  />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  {getProviderComponentDescription(
                    component.key,
                    component.status,
                    component.scannerAssurance,
                  )}
                </p>
                <dl className="mt-3 space-y-1 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt>Độ trễ</dt>
                    <dd>
                      {component.latencyMs === null
                        ? 'Không có dữ liệu'
                        : `${component.latencyMs} ms`}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Lần thành công gần nhất</dt>
                    <dd>{formatDate(component.lastSuccessfulCheck)}</dd>
                  </div>
                  {component.providerFreshness ? (
                    <div className="flex justify-between gap-3">
                      <dt>Độ mới</dt>
                      <dd className="mt-1">
                        <StatusBadge
                          presentation={getFreshnessStatusPresentation(component.providerFreshness)}
                        />
                      </dd>
                    </div>
                  ) : null}
                  {component.scannerEngineVersion ? (
                    <div className="flex justify-between gap-3">
                      <dt>Phiên bản trình quét</dt>
                      <dd>{component.scannerEngineVersion}</dd>
                    </div>
                  ) : null}
                  {component.scannerSignatureVersion ? (
                    <div className="flex justify-between gap-3">
                      <dt>Phiên bản chữ ký</dt>
                      <dd>{component.scannerSignatureVersion}</dd>
                    </div>
                  ) : null}
                </dl>
                {component.queueCounts ? (
                  <div className="mt-3 text-xs">
                    <p>
                      Đang chờ {component.queueCounts.waiting} · Đang hoạt động{' '}
                      {component.queueCounts.active} · Bị trễ {component.queueCounts.delayed} · Job
                      thất bại còn lưu {component.queueCounts.failed}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Số job thất bại do BullMQ lưu theo chính sách retention.
                    </p>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          <section className="border-b py-5" aria-labelledby="queue-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold" id="queue-heading">
                Hoạt động hàng đợi
              </h2>
              <span className="text-xs text-muted-foreground">
                {status.data.deadLetters.count} bản ghi dead-letter của ứng dụng
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Dead-letter là bản ghi lỗi cần điều tra hoặc replay; số này không phải tổng job thất
              bại BullMQ còn được lưu.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium" scope="col">
                      Hàng đợi
                    </th>
                    <th className="px-3 py-2 font-medium" scope="col">
                      Đang chờ
                    </th>
                    <th className="px-3 py-2 font-medium" scope="col">
                      Đang hoạt động
                    </th>
                    <th className="px-3 py-2 font-medium" scope="col">
                      Bị trễ
                    </th>
                    <th className="px-3 py-2 font-medium" scope="col">
                      Thất bại
                    </th>
                    <th className="py-2 pl-3 font-medium" scope="col">
                      Trạng thái
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {status.data.queues.map((queue) => (
                    <tr key={queue.name}>
                      <th className="py-2 pr-3 font-medium" scope="row">
                        {getQueueLabel(queue.name)}
                      </th>
                      <td className="px-3 py-2">{queue.counts?.waiting ?? 'Không khả dụng'}</td>
                      <td className="px-3 py-2">{queue.counts?.active ?? 'Không khả dụng'}</td>
                      <td className="px-3 py-2">{queue.counts?.delayed ?? 'Không khả dụng'}</td>
                      <td className="px-3 py-2">{queue.counts?.failed ?? 'Không khả dụng'}</td>
                      <td className="py-2 pl-3">
                        <Status status={queue.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="grid gap-6 border-b py-5 lg:grid-cols-2">
            <section aria-labelledby="alerts-heading">
              <h2 className="text-base font-semibold" id="alerts-heading">
                Cảnh báo vận hành
              </h2>
              {status.data.alerts.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Chưa ghi nhận cảnh báo.</p>
              ) : (
                <ul className="mt-3 divide-y">
                  {status.data.alerts.slice(0, 8).map((alert) => (
                    <li className="py-2" key={alert.code}>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium">
                          {getOperationalAlertTitle(alert.code)}
                        </span>
                        <span className="flex flex-wrap justify-end gap-2">
                          <StatusBadge presentation={getSeverityPresentation(alert.severity)} />
                          <StatusBadge
                            presentation={getOperationalAlertStatePresentation(alert.state)}
                          />
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {getOperationalAlertDescription(alert.code)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Hướng dẫn xử lý: {getRunbookLabel(alert.runbookKey)}
                      </p>
                      <details className="mt-2 text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Chi tiết kỹ thuật</summary>
                        <p className="mt-1 break-all">Mã kỹ thuật: {alert.code}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="errors-heading">
              <h2 className="text-base font-semibold" id="errors-heading">
                Nhóm lỗi gần đây
              </h2>
              {status.data.errors.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Chưa ghi nhận lỗi runtime.</p>
              ) : (
                <ul className="mt-3 divide-y">
                  {status.data.errors.slice(0, 8).map((error) => (
                    <li className="py-2" key={error.fingerprint}>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium">
                          {getRuntimeErrorTitle(error.errorCode)}
                        </span>
                        <span className="flex items-center gap-2">
                          <StatusBadge presentation={getSeverityPresentation(error.severity)} />
                          <span className="text-xs">{error.count} lần</span>
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Thành phần: {getOperationsComponentLabel(error.component)}
                      </p>
                      <details className="mt-2 text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Chi tiết kỹ thuật</summary>
                        <p className="mt-1 break-all">Mã kỹ thuật: {error.errorCode}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            {status.data.metrics.length} chuỗi chỉ số được lưu trong tiến trình này. Kiểm tra nhà
            cung cấp dùng chính sách {status.data.providers.policyVersion}.
          </p>
        </>
      ) : null}
      {refresh.isError ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {getAdminErrorMessage(refresh.error)}
        </p>
      ) : null}
    </section>
  );
}
