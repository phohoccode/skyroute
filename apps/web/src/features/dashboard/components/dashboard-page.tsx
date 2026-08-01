'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  BatteryMedium,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Plane,
  Plus,
  RefreshCw,
  Route,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

import { DashboardSkeleton } from '@web/components/shared/loading-skeletons';
import { getDashboardActionLabel, getDashboardAlertCopy } from '@web/content/vi/domain-messages';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiDateTime } from '@web/lib/date-time';
import { cn } from '@web/lib/utils';

import { dashboardQueryKeys, getDashboard } from '../api/dashboard-api';
import type { DashboardAlertSeverity } from '../types';
import { StatusBadge } from '@web/components/status/status-badge';
import {
  getDashboardAlertPresentation,
  getDashboardDataStatePresentation,
  getDroneSourcePresentation,
} from '@web/features/dashboard/status-presentations';
import { getFlightPlanStatusPresentation } from '@web/features/flight-plans/status-presentations';

function severityPresentation(severity: DashboardAlertSeverity) {
  if (severity === 'BLOCKING') {
    return { Icon: ShieldAlert, className: 'border-destructive/40 bg-destructive/5' };
  }
  if (severity === 'WARNING') {
    return { Icon: CircleAlert, className: 'border-warning/50 bg-warning/5' };
  }
  return { Icon: AlertCircle, className: 'border-border bg-muted/30' };
}

export function DashboardPage() {
  const { request } = useAuth();
  const dashboard = useQuery({
    queryKey: dashboardQueryKeys.overview(),
    queryFn: () => getDashboard(request),
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

  if (dashboard.isPending) return <DashboardSkeleton />;
  if (dashboard.isError) {
    return (
      <section className="mx-auto max-w-xl py-16 text-center" role="alert">
        <AlertCircle aria-hidden="true" className="mx-auto size-6 text-destructive" />
        <h1 className="mt-4 text-xl font-semibold">Không thể tải tổng quan</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          SkyRoute không thể tải thông tin tổng hợp của bạn. Hệ thống không hiển thị dữ liệu thay
          thế.
        </p>
        <button
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => void dashboard.refetch()}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Thử lại
        </button>
      </section>
    );
  }

  const data = dashboard.data;
  const isNewWorkspace = data.droneSummary.activeDroneCount === 0;
  const summaryCards: readonly Readonly<{
    Icon: LucideIcon;
    label: string;
    value: number;
  }>[] = [
    { Icon: Plane, label: 'Drone đang hoạt động', value: data.droneSummary.activeDroneCount },
    {
      Icon: BatteryMedium,
      label: 'Pin đang hoạt động',
      value: data.droneSummary.activeBatteryCount,
    },
    {
      Icon: CircleAlert,
      label: 'Thiếu pin',
      value: data.droneSummary.dronesMissingBatteryCount,
    },
    {
      Icon: ShieldAlert,
      label: 'Pin có sức khỏe thấp',
      value: data.droneSummary.lowHealthBatteryCount,
    },
  ];

  return (
    <div
      aria-busy={dashboard.isFetching}
      className="motion-data-region mx-auto max-w-7xl space-y-8"
      data-fetching={dashboard.isFetching}
    >
      <header className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Không gian chuyến bay</p>
          <h1 className="mt-1 text-2xl font-semibold">Chào mừng, {data.currentUser.displayName}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Đã cập nhật {formatUiDateTime(data.generatedAt)}
          </p>
        </div>
        <button
          className="motion-action inline-flex min-h-11 items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          disabled={dashboard.isFetching}
          onClick={() => void dashboard.refetch()}
          type="button"
        >
          {dashboard.isFetching ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <RefreshCw aria-hidden="true" className="size-4" />
          )}
          {dashboard.isFetching ? 'Đang làm mới...' : 'Làm mới'}
        </button>
      </header>

      {data.alerts.length > 0 ? (
        <section aria-labelledby="attention-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold" id="attention-heading">
              Cần chú ý
            </h2>
            <span className="text-xs text-muted-foreground">{data.alerts.length} cảnh báo</span>
          </div>
          <div className="space-y-2">
            {data.alerts.map((alert, index) => {
              const presentation = severityPresentation(alert.severity);
              const copy = getDashboardAlertCopy(alert.code);
              return (
                <article
                  className={cn(
                    'flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center',
                    presentation.className,
                  )}
                  key={`${alert.code}-${alert.relatedEntity.id ?? 'workspace'}-${index}`}
                >
                  <presentation.Icon aria-hidden="true" className="size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">
                        {copy?.title ?? 'Cảnh báo vận hành'}
                      </h3>
                      <StatusBadge presentation={getDashboardAlertPresentation(alert.severity)} />
                    </div>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {copy?.description ?? 'Có dữ liệu vận hành cần được xem xét.'}
                    </p>
                  </div>
                  <Link
                    className="motion-action inline-flex h-9 shrink-0 items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    href={alert.cta.href}
                  >
                    {copy?.cta ?? getDashboardActionLabel('', alert.cta.label)}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <section
          className="flex items-center gap-3 rounded-md border bg-success/5 p-4"
          role="status"
        >
          <CircleCheck aria-hidden="true" className="size-5 text-success" />
          <div>
            <h2 className="text-sm font-semibold">Không có cảnh báo tổng quan</h2>
            <p className="text-sm text-muted-foreground">
              Dữ liệu hiện tại trong không gian làm việc không cần xử lý.
            </p>
          </div>
        </section>
      )}

      <section aria-labelledby="quick-actions-heading">
        <h2 className="text-lg font-semibold" id="quick-actions-heading">
          Thao tác nhanh
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.quickActions.map((action) => {
            const Icon =
              action.code === 'ADD_DRONE' ? Plus : action.code.includes('DRONE') ? Plane : Route;
            return action.enabled ? (
              <Link
                className="motion-action flex min-h-20 items-center gap-3 rounded-md border bg-card p-4 text-sm font-medium hover:bg-muted hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                href={action.href}
                key={action.code}
              >
                <Icon aria-hidden="true" className="size-5 text-primary" />
                <span className="flex-1">{getDashboardActionLabel(action.code, action.label)}</span>
                <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </Link>
            ) : (
              <div
                aria-disabled="true"
                className="min-h-20 rounded-md border bg-muted/40 p-4 text-sm"
                key={action.code}
              >
                <div className="flex items-center gap-3 font-medium text-muted-foreground">
                  <Icon aria-hidden="true" className="size-5" />
                  {getDashboardActionLabel(action.code, action.label)}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {action.code === 'CREATE_FLIGHT_PLAN'
                    ? 'Hãy thêm drone và pin đang hoạt động trước.'
                    : action.reason}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="recent-plans-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold" id="recent-plans-heading">
            Kế hoạch bay gần đây
          </h2>
          <Link
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline"
            href="/flight-plans"
          >
            Xem tất cả
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        {data.recentPlans.length === 0 ? (
          <div className="mt-3 rounded-md border border-dashed p-8 text-center">
            <Route aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
            <h3 className="mt-3 text-sm font-semibold">Chưa có kế hoạch bay</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {isNewWorkspace
                ? 'Thêm drone và pin đầu tiên để bắt đầu lập kế hoạch.'
                : 'Tạo kế hoạch bay đầu tiên khi bạn đã sẵn sàng.'}
            </p>
            <Link
              className="mt-4 inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
              href={isNewWorkspace ? '/drones' : '/flight-plans/new'}
            >
              {isNewWorkspace ? 'Thêm drone đầu tiên' : 'Tạo kế hoạch bay đầu tiên'}
            </Link>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-md border">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium" scope="col">
                    Kế hoạch
                  </th>
                  <th className="px-4 py-3 font-medium" scope="col">
                    Drone
                  </th>
                  <th className="px-4 py-3 font-medium" scope="col">
                    Lịch bay
                  </th>
                  <th className="px-4 py-3 font-medium" scope="col">
                    Trạng thái
                  </th>
                  <th className="px-4 py-3 font-medium" scope="col">
                    Dữ liệu
                  </th>
                  <th className="px-4 py-3 text-right font-medium" scope="col">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.recentPlans.map((plan) => (
                  <tr key={plan.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{plan.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Đã cập nhật {formatUiDateTime(plan.updatedAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">{plan.selectedDrone.displayName}</td>
                    <td className="px-4 py-3">{formatUiDateTime(plan.scheduledAt)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge presentation={getFlightPlanStatusPresentation(plan.status)} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        presentation={getDashboardDataStatePresentation(plan.dataState)}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        className="font-medium text-primary hover:underline"
                        href={plan.action.href}
                      >
                        {getDashboardActionLabel('', plan.action.label)}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="aircraft-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold" id="aircraft-heading">
            Tổng quan drone
          </h2>
          <Link className="text-sm font-medium text-primary hover:underline" href="/drones">
            Quản lý drone
          </Link>
        </div>
        <dl className="mt-3 grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {summaryCards.map(({ Icon, label, value }) => (
            <div className="bg-card p-4" key={label}>
              <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </dt>
              <dd className="mt-2 text-2xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {data.droneSummary.recentDrones.length > 0 ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {data.droneSummary.recentDrones.map((drone) => (
              <article className="rounded-md border bg-card p-4" key={drone.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold">{drone.displayName}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{drone.configurationLabel}</p>
                  </div>
                  <StatusBadge presentation={getDroneSourcePresentation(drone.source)} />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  {drone.activeBatteryCount} active batter
                  {drone.activeBatteryCount === 1 ? 'y' : 'ies'}
                </p>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
