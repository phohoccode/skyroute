'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CircleAlert,
  ClipboardPlus,
  Copy,
  LoaderCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import {
  archiveFlightPlan,
  cloneFlightPlan,
  flightPlanQueryKeys,
  getFlightPlans,
} from '../api/flight-plan-api';
import { getFlightPlanErrorMessage } from '../errors/flight-plan-error-messages';
import { flightPlanStatuses, type FlightPlanListFilter, type FlightPlanListItem } from '../types';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { formatUiDateTime } from '@web/lib/date-time';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';
import { cn } from '@web/lib/utils';

const inputClassName =
  'motion-control h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClassName =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const pageSize = 20;

const statusLabels: Record<(typeof flightPlanStatuses)[number], string> = {
  DRAFT: 'Bản nháp',
  ANALYZING: 'Đang phân tích',
  ANALYZED: 'Đã phân tích',
  ANALYSIS_FAILED: 'Phân tích thất bại',
  READY: 'Sẵn sàng',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
};

function formatScheduledAt(value: string): string {
  return formatUiDateTime(value, 'Không có thời gian dự kiến');
}

function RouteState({ complete }: Readonly<{ complete: boolean }>) {
  return (
    <span className={cn('text-sm font-medium', complete ? 'text-success' : 'text-warning')}>
      {complete ? 'Lộ trình hoàn chỉnh' : 'Lộ trình chưa hoàn chỉnh'}
    </span>
  );
}

function StatusBadge({ status }: Readonly<{ status: FlightPlanListItem['status'] }>) {
  return (
    <span className="motion-status inline-flex items-center rounded-md border bg-muted px-2 py-1 text-xs font-medium">
      Trạng thái: {statusLabels[status]}
    </span>
  );
}

type ArchiveDialogProps = Readonly<{
  isArchiving: boolean;
  plan: FlightPlanListItem;
  onCancel(): void;
  onConfirm(): void;
}>;

function ArchiveDialog({ isArchiving, plan, onCancel, onConfirm }: ArchiveDialogProps) {
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmButtonRef.current?.focus();
  }, []);

  return (
    <div
      aria-describedby="archive-flight-plan-description"
      aria-labelledby="archive-flight-plan-title"
      className="motion-backdrop-enter fixed inset-0 z-50 grid place-items-center bg-foreground/20 p-4"
      role="alertdialog"
    >
      <section className="motion-state-enter w-full max-w-md rounded-md border bg-card p-5 shadow-lg">
        <h2 className="text-lg font-semibold" id="archive-flight-plan-title">
          Lưu trữ {plan.name}?
        </h2>
        <p className="mt-2 text-sm text-muted-foreground" id="archive-flight-plan-description">
          Thao tác này loại kế hoạch bay khỏi danh sách đang hoạt động. Lịch sử vẫn được giữ và kế
          hoạch không thể chỉnh sửa sau đó.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            className={secondaryButtonClassName}
            disabled={isArchiving}
            onClick={onCancel}
            type="button"
          >
            Hủy
          </button>
          <button
            className="motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-destructive px-3 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isArchiving}
            onClick={onConfirm}
            ref={confirmButtonRef}
            type="button"
          >
            {isArchiving ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : null}
            {isArchiving ? 'Đang lưu trữ...' : 'Lưu trữ kế hoạch bay'}
          </button>
        </div>
      </section>
    </div>
  );
}

function FlightPlanRow({
  isArchiving,
  isCloning,
  plan,
  onArchive,
  onClone,
}: Readonly<{
  isArchiving: boolean;
  isCloning: boolean;
  plan: FlightPlanListItem;
  onArchive(plan: FlightPlanListItem): void;
  onClone(id: string): void;
}>) {
  return (
    <article className="grid gap-4 border-b py-5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            className="font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            href={`/flight-plans/${plan.id}`}
          >
            {plan.name}
          </Link>
          <StatusBadge status={plan.status} />
          <RouteState complete={plan.routeComplete} />
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="sr-only">Drone</dt>
            <dd>Drone: {plan.userDroneName}</dd>
          </div>
          <div>
            <dt className="sr-only">Pin</dt>
            <dd>Pin: {plan.batteryName}</dd>
          </div>
          <div>
            <dt className="sr-only">Thời gian dự kiến</dt>
            <dd>Dự kiến: {formatScheduledAt(plan.scheduledAt)}</dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        <Link className={secondaryButtonClassName} href={`/flight-plans/${plan.id}`}>
          Chỉnh sửa
        </Link>
        <button
          className={secondaryButtonClassName}
          disabled={isCloning || isArchiving}
          onClick={() => onClone(plan.id)}
          type="button"
        >
          {isCloning ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Copy aria-hidden="true" className="size-4" />
          )}
          {isCloning ? 'Đang sao chép...' : 'Sao chép'}
        </button>
        <button
          className={secondaryButtonClassName}
          disabled={isCloning || isArchiving}
          onClick={() => onArchive(plan)}
          type="button"
        >
          <Archive aria-hidden="true" className="size-4" />
          Lưu trữ
        </button>
      </div>
    </article>
  );
}

function FlightPlanTableRow({
  isArchiving,
  isCloning,
  plan,
  onArchive,
  onClone,
}: Readonly<{
  isArchiving: boolean;
  isCloning: boolean;
  plan: FlightPlanListItem;
  onArchive(plan: FlightPlanListItem): void;
  onClone(id: string): void;
}>) {
  return (
    <tr className="border-b align-top">
      <td className="p-3">
        <Link className="font-semibold hover:underline" href={`/flight-plans/${plan.id}`}>
          {plan.name}
        </Link>
        <div className="mt-2 flex flex-wrap gap-2">
          <StatusBadge status={plan.status} />
          <RouteState complete={plan.routeComplete} />
        </div>
      </td>
      <td className="p-3">{plan.userDroneName}</td>
      <td className="p-3">{plan.batteryName}</td>
      <td className="p-3">{formatScheduledAt(plan.scheduledAt)}</td>
      <td className="p-3">
        <div className="flex flex-wrap justify-end gap-2">
          <Link className={secondaryButtonClassName} href={`/flight-plans/${plan.id}`}>
            Chỉnh sửa
          </Link>
          <button
            className={secondaryButtonClassName}
            disabled={isCloning || isArchiving}
            onClick={() => onClone(plan.id)}
            type="button"
          >
            {isCloning ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
            {isCloning ? 'Đang sao chép...' : 'Sao chép'}
          </button>
          <button
            className={secondaryButtonClassName}
            disabled={isCloning || isArchiving}
            onClick={() => onArchive(plan)}
            type="button"
          >
            <Archive aria-hidden="true" className="size-4" /> Lưu trữ
          </button>
        </div>
      </td>
    </tr>
  );
}

export function FlightPlanListPage() {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const [status, setStatus] = useState<FlightPlanListItem['status'] | ''>('');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(debouncedSearch, page, setPage);
  const [archiveTarget, setArchiveTarget] = useState<FlightPlanListItem | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const filter: FlightPlanListFilter = {
    page: queryPage,
    pageSize,
    ...(debouncedSearch.length === 0 ? {} : { search: debouncedSearch }),
    ...(status === '' ? {} : { status }),
  };
  const plansQuery = useQuery({
    queryKey: flightPlanQueryKeys.list(filter),
    queryFn: ({ signal }) => getFlightPlans(request, filter, signal),
    placeholderData: (previousData) => previousData,
  });
  const cloneMutation = useMutation({
    mutationFn: (id: string) => cloneFlightPlan(request, id),
    onSuccess: async () => {
      setMutationError(null);
      await queryClient.invalidateQueries({ queryKey: flightPlanQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
    onError: (error: unknown) => setMutationError(getFlightPlanErrorMessage(error, 'clone')),
  });
  const archiveMutation = useMutation({
    mutationFn: (id: string) => archiveFlightPlan(request, id),
    onSuccess: async () => {
      setArchiveTarget(null);
      setMutationError(null);
      await queryClient.invalidateQueries({ queryKey: flightPlanQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
    onError: (error: unknown) => setMutationError(getFlightPlanErrorMessage(error, 'archive')),
  });
  const hasFilter = debouncedSearch.length > 0 || status !== '';
  const totalPages = plansQuery.data === undefined ? 1 : Math.max(1, plansQuery.data.totalPages);

  return (
    <section aria-labelledby="flight-plans-heading" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="flight-plans-heading">
            Kế hoạch bay
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tạo, xem xét, sao chép và lưu trữ các kế hoạch đang hoạt động.
          </p>
        </div>
        <Link className={primaryButtonClassName} href="/flight-plans/new">
          <ClipboardPlus aria-hidden="true" className="size-4" />
          Kế hoạch bay mới
        </Link>
      </div>
      <div className="mt-6 grid gap-3 border-y py-4 md:grid-cols-[minmax(0,1fr)_14rem]">
        <label className="relative block" htmlFor="flight-plan-search">
          <span className="sr-only">Tìm kế hoạch bay</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClassName} pl-9`}
            id="flight-plan-search"
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Tìm theo tên kế hoạch"
            value={searchInput}
          />
        </label>
        <label className="block" htmlFor="flight-plan-status">
          <span className="sr-only">Lọc theo trạng thái</span>
          <select
            className={inputClassName}
            id="flight-plan-status"
            onChange={(event) => {
              setStatus(event.target.value as FlightPlanListItem['status'] | '');
              setPage(1);
            }}
            value={status}
          >
            <option value="">Tất cả trạng thái đang hoạt động</option>
            {flightPlanStatuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {mutationError === null ? null : (
        <p className="mt-4 flex gap-2 text-sm text-destructive" role="alert">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {mutationError}
        </p>
      )}
      <div
        aria-busy={plansQuery.isFetching}
        aria-live="polite"
        className="motion-data-region mt-4"
        data-fetching={plansQuery.isFetching && !plansQuery.isLoading}
      >
        {plansQuery.isLoading ? <CollectionSkeleton label="Đang tải kế hoạch bay" /> : null}
        {plansQuery.isError ? (
          <div className="border p-5" role="alert">
            <p className="flex gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              {getFlightPlanErrorMessage(plansQuery.error, 'load')}
            </p>
            <button
              className={`${secondaryButtonClassName} mt-4`}
              onClick={() => void plansQuery.refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Thử lại
            </button>
          </div>
        ) : null}
        {plansQuery.isFetching && !plansQuery.isLoading ? (
          <p className="mb-3 text-sm text-muted-foreground" role="status">
            Đang cập nhật kế hoạch bay...
          </p>
        ) : null}
        {plansQuery.data !== undefined && plansQuery.data.items.length === 0 ? (
          <div className="border p-6 text-sm text-muted-foreground" role="status">
            <p className="font-medium text-foreground">
              {hasFilter
                ? 'Không có kế hoạch bay đang hoạt động phù hợp'
                : 'Chưa có kế hoạch bay đang hoạt động'}
            </p>
            <p className="mt-1">
              {hasFilter
                ? 'Hãy thay đổi tìm kiếm hoặc bộ lọc trạng thái để xem kế hoạch khác.'
                : 'Tạo kế hoạch khi drone và pin đã sẵn sàng.'}
            </p>
          </div>
        ) : null}
        {plansQuery.data !== undefined && plansQuery.data.items.length > 0 ? (
          <>
            <ul className="divide-y border-x border-y px-5 md:hidden">
              {plansQuery.data.items.map((plan) => (
                <li key={plan.id}>
                  <FlightPlanRow
                    isArchiving={archiveMutation.isPending && archiveTarget?.id === plan.id}
                    isCloning={cloneMutation.isPending && cloneMutation.variables === plan.id}
                    onArchive={setArchiveTarget}
                    onClone={(id) => {
                      setMutationError(null);
                      cloneMutation.mutate(id);
                    }}
                    plan={plan}
                  />
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto border-y md:block">
              <table className="w-full min-w-[60rem] text-left text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="p-3">Kế hoạch bay</th>
                    <th className="p-3">Drone</th>
                    <th className="p-3">Pin</th>
                    <th className="p-3">Lịch bay</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {plansQuery.data.items.map((plan) => (
                    <FlightPlanTableRow
                      isArchiving={archiveMutation.isPending && archiveTarget?.id === plan.id}
                      isCloning={cloneMutation.isPending && cloneMutation.variables === plan.id}
                      key={plan.id}
                      onArchive={setArchiveTarget}
                      onClone={(id) => {
                        setMutationError(null);
                        cloneMutation.mutate(id);
                      }}
                      plan={plan}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
      {plansQuery.data === undefined || totalPages <= 1 ? null : (
        <nav
          aria-label="Phân trang kế hoạch bay"
          className="mt-4 flex items-center justify-between gap-3"
        >
          <p className="text-sm text-muted-foreground">
            Trang {queryPage} trên {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              className={secondaryButtonClassName}
              disabled={queryPage === 1 || plansQuery.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              type="button"
            >
              Trước
            </button>
            <button
              className={secondaryButtonClassName}
              disabled={queryPage >= totalPages || plansQuery.isFetching}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Tiếp theo
            </button>
          </div>
        </nav>
      )}
      {archiveTarget === null ? null : (
        <ArchiveDialog
          isArchiving={archiveMutation.isPending}
          onCancel={() => setArchiveTarget(null)}
          onConfirm={() => archiveMutation.mutate(archiveTarget.id)}
          plan={archiveTarget}
        />
      )}
    </section>
  );
}
