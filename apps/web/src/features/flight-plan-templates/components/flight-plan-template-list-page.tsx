'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, FileStack, RefreshCw, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiDateTime } from '@web/lib/date-time';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';

import {
  deleteFlightPlanTemplate,
  flightPlanTemplateQueryKeys,
  getFlightPlanTemplates,
} from '../api/flight-plan-template-api';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplateListItem } from '../types';

const pageSize = 20;
const inputClassName = fieldControlStyles({ size: 'sm' });
const buttonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

export function FlightPlanTemplateListPage() {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedSearchValue(searchInput);
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(search, page, setPage);
  const [deleteTarget, setDeleteTarget] = useState<FlightPlanTemplateListItem | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const filter = {
    page: queryPage,
    pageSize,
    ...(search.length === 0 ? {} : { search }),
  };
  const templatesQuery = useQuery({
    queryKey: flightPlanTemplateQueryKeys.list(filter),
    queryFn: ({ signal }) => getFlightPlanTemplates(request, filter, signal),
    placeholderData: (previous) => previous,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFlightPlanTemplate(request, id),
    onSuccess: async () => {
      setDeleteTarget(null);
      setMutationError(null);
      await queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.all });
    },
    onError: (error: unknown) =>
      setMutationError(getFlightPlanTemplateErrorMessage(error, 'delete')),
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
            Tái sử dụng lộ trình đã lưu với drone, pin và thời gian hiện hành.
          </p>
        </div>
        <Link className={primaryButtonClassName} href="/flight-plans">
          <FileStack aria-hidden="true" className="size-4" />
          Chọn kế hoạch nguồn
        </Link>
      </div>

      <label className="relative mt-6 block border-y py-4" htmlFor="template-search">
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
              {search.length > 0 ? 'Không có mẫu phù hợp' : 'Chưa có mẫu kế hoạch'}
            </p>
            <p className="mt-1">
              {search.length > 0
                ? 'Hãy thay đổi từ khóa để xem mẫu khác.'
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
                  <Link
                    className="font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    href={`/flight-plan-templates/${template.id}`}
                  >
                    {template.name}
                  </Link>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {template.description ?? 'Không có mô tả.'}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {template.waypointCount} điểm · Cập nhật {formatUiDateTime(template.updatedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <Link className={buttonClassName} href={`/flight-plan-templates/${template.id}`}>
                    Xem chi tiết
                  </Link>
                  <Link
                    className={primaryButtonClassName}
                    href={`/flight-plan-templates/${template.id}/use`}
                  >
                    Dùng mẫu
                  </Link>
                  <button
                    aria-label={`Xóa mẫu ${template.name}`}
                    className={buttonClassName}
                    onClick={() => {
                      setMutationError(null);
                      setDeleteTarget(template);
                    }}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="size-4" /> Xóa
                  </button>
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

      {deleteTarget === null ? null : (
        <ConfirmationDialog
          actionLabel="Xóa mẫu"
          description="Mẫu sẽ không còn xuất hiện hoặc dùng được. Các kế hoạch đã tạo từ mẫu không bị thay đổi."
          intent="destructive"
          onConfirm={() => deleteMutation.mutate(deleteTarget.id)}
          onOpenChange={(open) => !open && setDeleteTarget(null)}
          open
          pending={deleteMutation.isPending}
          pendingLabel="Đang xóa..."
          title={`Xóa mẫu ${deleteTarget.name}?`}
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
