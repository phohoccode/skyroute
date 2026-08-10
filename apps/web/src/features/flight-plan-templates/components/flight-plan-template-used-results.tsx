'use client';

import { CircleAlert, RefreshCw } from 'lucide-react';
import Link from 'next/link';

import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { buttonStyles } from '@web/components/ui/button';
import { formatUiDateTime } from '@web/lib/date-time';

import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { UsedFlightPlanTemplateListPage } from '../types';

const buttonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

export function FlightPlanTemplateUsedResults({
  data,
  error,
  hasFilter,
  isFetching,
  isLoading,
  onClearFilters,
  onPageChange,
  onRetry,
  page,
}: Readonly<{
  data?: UsedFlightPlanTemplateListPage;
  error: unknown;
  hasFilter: boolean;
  isFetching: boolean;
  isLoading: boolean;
  onClearFilters(): void;
  onPageChange(page: number): void;
  onRetry(): void;
  page: number;
}>) {
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  return (
    <div
      aria-busy={isFetching}
      className="motion-data-region mt-4"
      data-fetching={isFetching && !isLoading}
    >
      {isLoading ? <CollectionSkeleton label="Đang tải lịch sử mẫu đã sử dụng" /> : null}
      {isFetching && !isLoading ? (
        <p className="mb-3 text-sm text-muted-foreground" role="status">
          Đang cập nhật lịch sử...
        </p>
      ) : null}
      {error === null ? null : (
        <div className="border p-5" role="alert">
          <p className="flex gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            {getFlightPlanTemplateErrorMessage(error, 'load-used')}
          </p>
          <button className={`${buttonClassName} mt-4`} onClick={onRetry} type="button">
            <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
          </button>
        </div>
      )}
      {error === null && data?.items.length === 0 ? (
        <div className="border p-6 text-sm text-muted-foreground" role="status">
          <p className="font-medium text-foreground">
            {hasFilter ? 'Không có lịch sử phù hợp' : 'Bạn chưa sử dụng mẫu kế hoạch nào'}
          </p>
          <p className="mt-1">
            {hasFilter
              ? 'Hãy thay đổi từ khóa để xem lịch sử khác.'
              : 'Khi bạn tạo kế hoạch từ một mẫu, mẫu đó sẽ xuất hiện tại đây.'}
          </p>
          {hasFilter ? (
            <button className={`${buttonClassName} mt-4`} onClick={onClearFilters} type="button">
              Xóa tìm kiếm
            </button>
          ) : (
            <Link className={`${primaryButtonClassName} mt-4`} href="/flight-plan-templates">
              Khám phá mẫu
            </Link>
          )}
        </div>
      ) : null}
      {data === undefined || data.items.length === 0 ? null : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.items.map((item) => (
            <li className="border p-5" key={item.templateId}>
              <h2 className="font-semibold">
                {item.template?.name ?? 'Mẫu không còn được chia sẻ'}
              </h2>
              {item.template === null ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Lộ trình hiện tại không còn khả dụng. Kế hoạch đã tạo của bạn vẫn được giữ nguyên.
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  Bởi {item.template.author.displayName}
                </p>
              )}
              <dl className="mt-4 space-y-1 text-sm text-muted-foreground">
                <div className="flex justify-between gap-3">
                  <dt>Số lần đã dùng</dt>
                  <dd>{item.timesUsedByCurrentUser}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Lần gần nhất</dt>
                  <dd>{formatUiDateTime(item.lastUsedAt)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Phiên bản gần nhất</dt>
                  <dd>{item.lastUsedVersionNumber ?? 'Không xác định'}</dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  className={buttonClassName}
                  href={`/flight-plans/${item.relatedFlightPlan.id}`}
                >
                  Xem kế hoạch đã tạo
                </Link>
                {item.template === null ? null : (
                  <Link
                    className={primaryButtonClassName}
                    href={`/flight-plan-templates/${item.template.id}/use`}
                  >
                    Dùng lại
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data === undefined || totalPages <= 1 ? null : (
        <nav aria-label="Phân trang mẫu đã sử dụng" className="mt-4 flex justify-between">
          <p className="text-sm text-muted-foreground">
            Trang {page} trên {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              className={buttonClassName}
              disabled={page === 1 || isFetching}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              type="button"
            >
              Trước
            </button>
            <button
              className={buttonClassName}
              disabled={page >= totalPages || isFetching}
              onClick={() => onPageChange(page + 1)}
              type="button"
            >
              Tiếp theo
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
