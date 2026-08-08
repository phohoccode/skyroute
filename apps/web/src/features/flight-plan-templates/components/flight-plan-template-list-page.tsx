'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CircleAlert, FileStack, RefreshCw, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { StatusBadge } from '@web/components/status/status-badge';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiDateTime } from '@web/lib/date-time';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';

import {
  archiveFlightPlanTemplate,
  flightPlanTemplateQueryKeys,
  getMyFlightPlanTemplates,
  getPublicFlightPlanTemplates,
} from '../api/flight-plan-template-api';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import { flightPlanTemplateStatusPresentations } from '../template-status-presentation';
import type { FlightPlanTemplateListItem } from '../types';

const pageSize = 20;
const inputClassName = fieldControlStyles({ size: 'sm' });
const buttonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

type TemplateView = 'mine' | 'public';

export function FlightPlanTemplateListPage() {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [view, setView] = useState<TemplateView>('public');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedSearchValue(searchInput);
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(`${view}:${search}`, page, setPage);
  const [archiveTarget, setArchiveTarget] = useState<FlightPlanTemplateListItem | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const filter = {
    page: queryPage,
    pageSize,
    ...(search.length === 0 ? {} : { search }),
  };
  const templatesQuery = useQuery({
    queryKey:
      view === 'mine'
        ? flightPlanTemplateQueryKeys.mine(filter)
        : flightPlanTemplateQueryKeys.public(filter),
    queryFn: ({ signal }) =>
      view === 'mine'
        ? getMyFlightPlanTemplates(request, filter, signal)
        : getPublicFlightPlanTemplates(request, filter, signal),
    placeholderData: (previous) => previous,
  });
  const archiveMutation = useMutation({
    mutationFn: (id: string) => archiveFlightPlanTemplate(request, id),
    onSuccess: async () => {
      setArchiveTarget(null);
      setMutationError(null);
      await queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.all });
    },
    onError: (error: unknown) =>
      setMutationError(getFlightPlanTemplateErrorMessage(error, 'archive')),
  });
  const totalPages = Math.max(1, templatesQuery.data?.totalPages ?? 1);

  return (
    <section aria-labelledby="flight-plan-templates-heading" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="flight-plan-templates-heading">
            Mẫu kế hoạch
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Khám phá lộ trình đã công bố hoặc quản lý các mẫu của bạn.
          </p>
        </div>
        <Link className={primaryButtonClassName} href="/flight-plans">
          <FileStack aria-hidden="true" className="size-4" />
          Chọn kế hoạch nguồn
        </Link>
      </div>

      <div aria-label="Chế độ xem mẫu kế hoạch" className="mt-6 flex border-b" role="tablist">
        {(
          [
            ['public', 'Khám phá'],
            ['mine', 'Mẫu của tôi'],
          ] as const
        ).map(([value, label]) => (
          <button
            aria-selected={view === value}
            className={`border-b-2 px-4 py-3 text-sm font-medium ${
              view === value
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
            key={value}
            onClick={() => {
              setView(value);
              setPage(1);
            }}
            role="tab"
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <label className="relative block border-b py-4" htmlFor="template-search">
        <span className="sr-only">Tìm mẫu kế hoạch</span>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-7 size-4 text-muted-foreground"
        />
        <input
          className={`${inputClassName} pl-9`}
          id="template-search"
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Tìm theo tên mẫu"
          value={searchInput}
        />
      </label>

      <div aria-busy={templatesQuery.isFetching} className="motion-data-region mt-4">
        {templatesQuery.isLoading ? <CollectionSkeleton label="Đang tải mẫu kế hoạch" /> : null}
        {templatesQuery.isError ? (
          <div className="border p-5" role="alert">
            <p className="flex gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              {getFlightPlanTemplateErrorMessage(templatesQuery.error, 'load')}
            </p>
            <button
              className={`${buttonClassName} mt-4`}
              onClick={() => void templatesQuery.refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
            </button>
          </div>
        ) : null}
        {templatesQuery.data?.items.length === 0 ? (
          <div className="border p-6 text-sm text-muted-foreground" role="status">
            <p className="font-medium text-foreground">
              {search.length > 0
                ? 'Không có mẫu phù hợp'
                : view === 'public'
                  ? 'Chưa có mẫu được công bố'
                  : 'Bạn chưa có mẫu kế hoạch'}
            </p>
            <p className="mt-1">
              {search.length > 0
                ? 'Hãy thay đổi từ khóa để xem mẫu khác.'
                : view === 'public'
                  ? 'Hãy quay lại sau hoặc mở Mẫu của tôi để công bố một mẫu.'
                  : 'Mở một kế hoạch có lộ trình hoàn chỉnh và chọn “Lưu thành mẫu”.'}
            </p>
          </div>
        ) : null}
        {templatesQuery.data !== undefined && templatesQuery.data.items.length > 0 ? (
          <ul className="divide-y border">
            {templatesQuery.data.items.map((template) => (
              <li
                className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                key={template.id}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      className="font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      href={`/flight-plan-templates/${template.id}`}
                    >
                      {template.name}
                    </Link>
                    <StatusBadge
                      presentation={flightPlanTemplateStatusPresentations[template.status]}
                    />
                  </div>
                  {view === 'public' ? (
                    <p className="mt-1 break-words text-sm text-muted-foreground">
                      Bởi {template.author.displayName}
                    </p>
                  ) : null}
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {template.description ?? 'Không có mô tả.'}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {template.waypointCount} điểm · Phiên bản {template.versionNumber} · Cập nhật{' '}
                    {formatUiDateTime(template.updatedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <Link className={buttonClassName} href={`/flight-plan-templates/${template.id}`}>
                    Xem chi tiết
                  </Link>
                  {template.status === 'ARCHIVED' || template.status === 'HIDDEN' ? null : (
                    <Link
                      className={primaryButtonClassName}
                      href={`/flight-plan-templates/${template.id}/use`}
                    >
                      Dùng mẫu
                    </Link>
                  )}
                  {view !== 'mine' || template.status === 'ARCHIVED' ? null : (
                    <button
                      aria-label={`Lưu trữ mẫu ${template.name}`}
                      className={buttonClassName}
                      onClick={() => {
                        setMutationError(null);
                        setArchiveTarget(template);
                      }}
                      type="button"
                    >
                      <Archive aria-hidden="true" className="size-4" /> Lưu trữ
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {templatesQuery.data === undefined || totalPages <= 1 ? null : (
        <nav
          aria-label="Phân trang mẫu kế hoạch"
          className="mt-4 flex items-center justify-between"
        >
          <p className="text-sm text-muted-foreground">
            Trang {queryPage} trên {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              className={buttonClassName}
              disabled={queryPage === 1 || templatesQuery.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              type="button"
            >
              Trước
            </button>
            <button
              className={buttonClassName}
              disabled={queryPage >= totalPages || templatesQuery.isFetching}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Tiếp theo
            </button>
          </div>
        </nav>
      )}

      {archiveTarget === null ? null : (
        <ConfirmationDialog
          actionLabel="Lưu trữ mẫu"
          description="Mẫu sẽ không còn được khám phá hoặc dùng để tạo kế hoạch mới. Các kế hoạch đã tạo không bị thay đổi."
          intent="destructive"
          onConfirm={() => archiveMutation.mutate(archiveTarget.id)}
          onOpenChange={(open) => !open && setArchiveTarget(null)}
          open
          pending={archiveMutation.isPending}
          pendingLabel="Đang lưu trữ..."
          title={`Lưu trữ mẫu ${archiveTarget.name}?`}
        >
          {mutationError === null ? null : (
            <p className="text-sm text-destructive" role="alert">
              {mutationError}
            </p>
          )}
        </ConfirmationDialog>
      )}
    </section>
  );
}
