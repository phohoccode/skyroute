'use client';

import { Archive, CircleAlert, MapPin, RefreshCw, Route, Timer } from 'lucide-react';
import Link from 'next/link';

import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { StatusBadge } from '@web/components/status/status-badge';
import { buttonStyles } from '@web/components/ui/button';
import { formatUiDateTime } from '@web/lib/date-time';

import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import { flightPlanTemplateStatusPresentations } from '../template-status-presentation';
import {
  formatTemplateDistance,
  formatTemplateDuration,
  templateCategoryLabels,
} from '../template-discovery';
import type { FlightPlanTemplateListItem, FlightPlanTemplateListPage } from '../types';
import { FlightPlanTemplateMetrics } from './flight-plan-template-metrics';
import { FlightPlanTemplateSaveButton } from './flight-plan-template-save-button';

const buttonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

export function FlightPlanTemplateResults({
  data,
  error,
  hasFilter,
  isFetching,
  isLoading,
  onArchive,
  onClearFilters,
  onSelect,
  onPageChange,
  onRetry,
  page,
  view,
}: Readonly<{
  data?: FlightPlanTemplateListPage;
  error: unknown;
  hasFilter: boolean;
  isFetching: boolean;
  isLoading: boolean;
  onArchive(template: FlightPlanTemplateListItem): void;
  onClearFilters(): void;
  onSelect(id: string): void;
  onPageChange(page: number): void;
  onRetry(): void;
  page: number;
  view: 'discover' | 'mine' | 'saved';
}>) {
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const loadAction =
    view === 'discover' ? 'load-discover' : view === 'mine' ? 'load-mine' : 'load-saved';
  return (
    <>
      <div
        aria-busy={isFetching}
        className="motion-data-region mt-4"
        data-fetching={isFetching && !isLoading}
      >
        {isLoading ? <CollectionSkeleton label="Đang tải mẫu kế hoạch" /> : null}
        {isFetching && !isLoading ? (
          <p className="mb-3 text-sm text-muted-foreground" role="status">
            Đang cập nhật kết quả...
          </p>
        ) : null}
        {error !== null ? (
          <div className="border p-5" role="alert">
            <p className="flex gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              {getFlightPlanTemplateErrorMessage(error, loadAction)}
            </p>
            <button className={`${buttonClassName} mt-4`} onClick={onRetry} type="button">
              <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
            </button>
          </div>
        ) : null}
        {error === null && data?.items.length === 0 ? (
          <div className="border p-6 text-sm text-muted-foreground" role="status">
            <p className="font-medium text-foreground">
              {hasFilter
                ? 'Không có mẫu phù hợp'
                : view === 'discover'
                  ? 'Chưa có mẫu được công bố'
                  : view === 'mine'
                    ? 'Bạn chưa có mẫu kế hoạch'
                    : 'Bạn chưa lưu mẫu kế hoạch nào'}
            </p>
            <p className="mt-1">
              {hasFilter
                ? 'Hãy thay đổi từ khóa hoặc bộ lọc để xem mẫu khác.'
                : view === 'discover'
                  ? 'Hãy quay lại sau hoặc mở Mẫu của tôi để công bố một mẫu.'
                  : view === 'mine'
                    ? 'Mở một kế hoạch có lộ trình hoàn chỉnh và chọn “Lưu thành mẫu”.'
                    : 'Khám phá các mẫu được chia sẻ và chọn Lưu để xem lại sau.'}
            </p>
            {hasFilter ? (
              <button className={`${buttonClassName} mt-4`} onClick={onClearFilters} type="button">
                Xóa bộ lọc
              </button>
            ) : view === 'mine' ? (
              <Link className={`${buttonClassName} mt-4`} href="/flight-plans">
                Chọn kế hoạch nguồn
              </Link>
            ) : view === 'discover' ? (
              <Link className={`${buttonClassName} mt-4`} href="/flight-plan-templates?tab=mine">
                Mở mẫu của tôi
              </Link>
            ) : view === 'saved' ? (
              <Link className={`${buttonClassName} mt-4`} href="/flight-plan-templates">
                Khám phá mẫu
              </Link>
            ) : null}
          </div>
        ) : null}
        {data !== undefined && data.items.length > 0 ? (
          <>
            <p className="mb-3 text-sm text-muted-foreground" role="status">
              {data.total} kết quả
            </p>
            <ul className="grid gap-3 md:grid-cols-2">
              {data.items.map((template) => (
                <li
                  className="border p-5"
                  id={`template-card-${template.id}`}
                  key={template.id}
                  onFocusCapture={() => onSelect(template.id)}
                  onMouseEnter={() => onSelect(template.id)}
                >
                  <div className="mb-4 aspect-[16/9] overflow-hidden bg-muted">
                    {template.cover === null ? (
                      <div
                        aria-label="Mẫu chưa có ảnh bìa"
                        className="flex size-full items-center justify-center text-muted-foreground"
                        role="img"
                      >
                        <Route aria-hidden="true" className="size-8" />
                      </div>
                    ) : (
                      // Signed object-storage URLs are dynamic and bypass the Next image proxy.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        alt={template.cover.altText}
                        className="size-full object-cover"
                        height={template.cover.height}
                        loading="lazy"
                        src={template.cover.url}
                        width={template.cover.width}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        className="font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        href={`/flight-plan-templates/${template.id}`}
                      >
                        {template.name}
                      </Link>
                      {view !== 'mine' ? (
                        <p className="mt-1 break-words text-sm text-muted-foreground">
                          Bởi {template.author.displayName}
                        </p>
                      ) : null}
                    </div>
                    {view === 'mine' ? (
                      <StatusBadge
                        presentation={flightPlanTemplateStatusPresentations[template.status]}
                      />
                    ) : null}
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">
                    {template.description ?? 'Không có mô tả.'}
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <MapPin aria-hidden="true" className="size-3.5" />
                      <dt className="sr-only">Địa điểm</dt>
                      <dd className="truncate">{template.location?.label ?? 'Chưa xác định'}</dd>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Route aria-hidden="true" className="size-3.5" />
                      <dt className="sr-only">Khoảng cách</dt>
                      <dd>{formatTemplateDistance(template.routeSummary.distanceMeters)}</dd>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Timer aria-hidden="true" className="size-3.5" />
                      <dt className="sr-only">Thời lượng</dt>
                      <dd>{formatTemplateDuration(template.routeSummary.durationSeconds)}</dd>
                    </div>
                    <FlightPlanTemplateMetrics
                      averageRating={template.averageRating}
                      confirmedFlightCount={template.confirmedFlightCount}
                      ratingCount={template.ratingCount}
                      saveCount={template.saveCount}
                      useCount={template.useCount}
                    />
                  </dl>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {templateCategoryLabels[template.category]} · {template.waypointCount} điểm ·{' '}
                    {template.poiCount} điểm nổi bật · Phiên bản {template.versionNumber} · Cập nhật{' '}
                    {formatUiDateTime(template.updatedAt)}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      className={buttonClassName}
                      href={`/flight-plan-templates/${template.id}`}
                    >
                      Xem chi tiết
                    </Link>
                    {view === 'mine' ? null : <FlightPlanTemplateSaveButton template={template} />}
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
                        onClick={() => onArchive(template)}
                        type="button"
                      >
                        <Archive aria-hidden="true" className="size-4" /> Lưu trữ
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      {data === undefined || totalPages <= 1 ? null : (
        <nav
          aria-label="Phân trang mẫu kế hoạch"
          className="mt-4 flex items-center justify-between"
        >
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
    </>
  );
}
