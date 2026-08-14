'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plane, RefreshCw, Star } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiDateTime } from '@web/lib/date-time';

import {
  flightPlanTemplateQueryKeys,
  getFlightPlanTemplateReviews,
} from '../api/flight-plan-template-api';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplateReviewSort } from '../types';
import { FlightPlanTemplateReportDialog } from './flight-plan-template-report-dialog';

const pageSize = 10;

export function FlightPlanTemplateReviewList({
  reviewCount,
  myReviewId,
  templateId,
}: Readonly<{ myReviewId?: string; reviewCount: number; templateId: string }>) {
  const { request } = useAuth();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<FlightPlanTemplateReviewSort>('NEWEST');
  const filter = { page, pageSize, sort } as const;
  const reviewsQuery = useQuery({
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getFlightPlanTemplateReviews(request, templateId, filter, signal),
    queryKey: flightPlanTemplateQueryKeys.reviews(templateId, filter),
  });

  return (
    <section aria-labelledby="template-reviews-heading" className="space-y-4 border-b pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="template-reviews-heading">
            Nhận xét từ cộng đồng
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{reviewCount} nhận xét</p>
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium" htmlFor="template-review-sort">
            Sắp xếp nhận xét
          </label>
          <select
            className={fieldControlStyles({ className: 'min-w-36' })}
            id="template-review-sort"
            onChange={(event) => {
              setPage(1);
              setSort(event.target.value as FlightPlanTemplateReviewSort);
            }}
            value={sort}
          >
            <option value="NEWEST">Mới nhất</option>
            <option value="OLDEST">Cũ nhất</option>
          </select>
        </div>
      </div>

      {reviewsQuery.isLoading ? (
        <div aria-label="Đang tải nhận xét" className="space-y-3" role="status">
          {[1, 2].map((item) => (
            <div className="animate-pulse space-y-2 border-b py-4" key={item}>
              <div className="h-4 w-44 bg-muted" />
              <div className="h-4 w-full bg-muted" />
              <div className="h-4 w-2/3 bg-muted" />
            </div>
          ))}
        </div>
      ) : reviewsQuery.isError ? (
        <div role="alert">
          <p className="text-sm text-destructive">
            {getFlightPlanTemplateErrorMessage(reviewsQuery.error, 'load-reviews')}
          </p>
          <Button className="mt-3" onClick={() => void reviewsQuery.refetch()}>
            <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
          </Button>
        </div>
      ) : reviewsQuery.data?.items.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">Chưa có nhận xét nào.</p>
      ) : (
        <div aria-busy={reviewsQuery.isFetching || undefined}>
          {reviewsQuery.data?.items.map((review) => {
            const edited =
              new Date(review.updatedAt).getTime() > new Date(review.createdAt).getTime();
            return (
              <article className="space-y-2 border-b py-4 last:border-b-0" key={review.id}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 className="font-medium">{review.reviewer.displayName}</h3>
                  <span
                    className="inline-flex items-center gap-1 text-sm"
                    aria-label={`${review.score} trên 5 sao`}
                  >
                    <Star
                      aria-hidden="true"
                      className="size-4 fill-warning text-warning-foreground"
                    />
                    {review.score}/5
                  </span>
                  {review.hasConfirmedUsage ? (
                    <span className="inline-flex items-center gap-1 border px-2 py-0.5 text-xs font-medium">
                      <Plane aria-hidden="true" className="size-3.5" /> Đã thực hiện chuyến bay
                    </span>
                  ) : null}
                </div>
                <p className="whitespace-pre-wrap break-words text-sm">{review.body}</p>
                <p className="text-xs text-muted-foreground">
                  Phiên bản {review.version.versionNumber} · {formatUiDateTime(review.createdAt)}
                  {edited ? ' · Đã chỉnh sửa' : ''}
                </p>
                {review.id === myReviewId ? null : (
                  <FlightPlanTemplateReportDialog reviewId={review.id} templateId={templateId} />
                )}
              </article>
            );
          })}
        </div>
      )}

      {(reviewsQuery.data?.totalPages ?? 0) <= 1 ? null : (
        <nav aria-label="Phân trang nhận xét" className="flex items-center justify-between gap-3">
          <Button
            disabled={page <= 1 || reviewsQuery.isFetching}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="size-4" /> Trang trước
          </Button>
          <p className="text-sm text-muted-foreground">
            Trang {page} trên {reviewsQuery.data?.totalPages}
          </p>
          <Button
            disabled={page >= (reviewsQuery.data?.totalPages ?? 1) || reviewsQuery.isFetching}
            onClick={() => setPage((current) => current + 1)}
            type="button"
          >
            Trang sau <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      )}

      <p className="text-xs text-muted-foreground">
        Nhận xét là trải nghiệm chủ quan của người dùng, không phải chứng nhận an toàn hoặc phê
        duyệt bay.
      </p>
    </section>
  );
}
