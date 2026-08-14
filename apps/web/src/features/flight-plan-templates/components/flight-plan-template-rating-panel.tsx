'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageSquareX, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { Button, buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  flightPlanTemplateQueryKeys,
  putFlightPlanTemplateRating,
  removeFlightPlanTemplateReview,
  removeFlightPlanTemplateRating,
} from '../api/flight-plan-template-api';
import {
  invalidateTemplateRating,
  invalidateTemplateReview,
} from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplate, FlightPlanTemplateRatingEligibility } from '../types';
import {
  flightPlanTemplateRatingSchema,
  type FlightPlanTemplateRatingValues,
} from '../validation/flight-plan-template-schemas';

const useTemplateButtonClassName = buttonStyles({ variant: 'primary' });
const scores = [1, 2, 3, 4, 5] as const;

type RatingPanelTemplate = Omit<FlightPlanTemplate, 'ratingEligibility'> &
  Readonly<{ ratingEligibility?: FlightPlanTemplateRatingEligibility | null }>;

function eligibilityMessage(eligibility: FlightPlanTemplateRatingEligibility): string {
  switch (eligibility.reason) {
    case 'OWN_TEMPLATE':
      return 'Chủ sở hữu không thể đánh giá mẫu của chính mình.';
    case 'TEMPLATE_NOT_AVAILABLE':
      return 'Chỉ có thể thêm hoặc cập nhật đánh giá khi mẫu đang được công bố.';
    case 'NOT_USED':
      return 'Tạo và lưu một kế hoạch từ mẫu này để có thể đánh giá.';
    default:
      return '';
  }
}

function FlightPlanTemplateRatingEditor({
  eligibility,
  template,
}: Readonly<{
  eligibility: FlightPlanTemplateRatingEligibility;
  template: RatingPanelTemplate;
}>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteReview, setConfirmDeleteReview] = useState(false);
  const defaultVersionId =
    template.myRating?.templateVersionId ?? eligibility.eligibleVersions[0]?.versionId ?? '';
  const form = useForm<FlightPlanTemplateRatingValues>({
    defaultValues: {
      reviewBody: template.myReview?.body ?? '',
      score: template.myRating?.score ?? 0,
      templateVersionId: defaultVersionId,
    },
    resolver: zodResolver(flightPlanTemplateRatingSchema),
  });
  useEffect(() => {
    form.reset({
      reviewBody: template.myReview?.body ?? '',
      score: template.myRating?.score ?? 0,
      templateVersionId:
        template.myRating?.templateVersionId ?? eligibility.eligibleVersions[0]?.versionId ?? '',
    });
  }, [eligibility.eligibleVersions, form, template.myRating, template.myReview]);

  const putMutation = useMutation({
    mutationFn: (values: FlightPlanTemplateRatingValues) =>
      putFlightPlanTemplateRating(
        request,
        template.id,
        template.myReview?.moderationStatus === 'REMOVED'
          ? { score: values.score, templateVersionId: values.templateVersionId }
          : values,
      ),
    onSuccess: async (response) => {
      queryClient.setQueryData<FlightPlanTemplate>(
        flightPlanTemplateQueryKeys.detail(template.id),
        (current) => (current === undefined ? current : { ...current, ...response }),
      );
      await invalidateTemplateRating(queryClient, template.id);
    },
    onError: (error: unknown) =>
      form.setError('root', { message: getFlightPlanTemplateErrorMessage(error, 'rate') }),
  });
  const deleteMutation = useMutation({
    mutationFn: () => removeFlightPlanTemplateRating(request, template.id),
    onSuccess: async () => {
      setConfirmDelete(false);
      await invalidateTemplateRating(queryClient, template.id);
    },
  });
  const deleteReviewMutation = useMutation({
    mutationFn: () => removeFlightPlanTemplateReview(request, template.id),
    onSuccess: async () => {
      setConfirmDeleteReview(false);
      form.setValue('reviewBody', '');
      await invalidateTemplateReview(queryClient, template.id);
    },
  });
  const rootError = form.formState.errors.root?.message;
  const scoreError = form.formState.errors.score?.message;
  const versionError = form.formState.errors.templateVersionId?.message;
  const reviewError = form.formState.errors.reviewBody?.message;
  const reviewLength = useWatch({ control: form.control, name: 'reviewBody' }).length;

  return (
    <section aria-labelledby="template-rating-heading" className="border-y py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold" id="template-rating-heading">
            Đánh giá mẫu
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Đánh giá mức hữu ích của lộ trình và chia sẻ trải nghiệm nếu bạn muốn.
          </p>
        </div>
        <p className="text-sm font-medium">
          {template.averageRating === null
            ? 'Chưa có đánh giá'
            : `${template.averageRating.toLocaleString('vi-VN', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}/5 từ ${template.ratingCount} lượt · ${template.reviewCount} nhận xét`}
        </p>
      </div>

      {!eligibility.canRate ? (
        <div className="mt-4 text-sm">
          <p>{eligibilityMessage(eligibility)}</p>
          {eligibility.reason === 'NOT_USED' ? (
            <Link
              className={`${useTemplateButtonClassName} mt-3`}
              href={`/flight-plan-templates/${template.id}/use`}
            >
              Dùng mẫu để tạo kế hoạch
            </Link>
          ) : null}
        </div>
      ) : (
        <form
          className="mt-4 max-w-xl space-y-4"
          onSubmit={form.handleSubmit((values) => putMutation.mutate(values))}
        >
          {rootError === undefined ? null : <FormLevelError>{rootError}</FormLevelError>}
          <fieldset
            aria-describedby={scoreError === undefined ? undefined : 'template-rating-score-error'}
          >
            <legend className="text-sm font-medium">Số sao</legend>
            <Controller
              control={form.control}
              name="score"
              render={({ field }) => (
                <div className="mt-2 flex gap-1">
                  {scores.map((score) => (
                    <label className="cursor-pointer" key={score}>
                      <input
                        checked={field.value === score}
                        className="peer sr-only"
                        name={field.name}
                        onBlur={field.onBlur}
                        onChange={() => field.onChange(score)}
                        ref={field.ref}
                        type="radio"
                        value={score}
                      />
                      <span className="flex size-11 items-center justify-center border border-transparent peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                        <Star
                          aria-hidden="true"
                          className={
                            field.value >= score
                              ? 'size-6 fill-warning text-warning-foreground'
                              : 'size-6 text-muted-foreground'
                          }
                        />
                        <span className="sr-only">{score} sao</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            />
          </fieldset>
          <FieldErrorMessage id="template-rating-score-error" message={scoreError} />

          {eligibility.eligibleVersions.length > 1 ? (
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="template-rating-version">
                Phiên bản đã sử dụng
              </label>
              <select
                aria-describedby={
                  versionError === undefined ? undefined : 'template-rating-version-error'
                }
                aria-invalid={versionError === undefined ? undefined : true}
                className={fieldControlStyles()}
                id="template-rating-version"
                {...form.register('templateVersionId')}
              >
                {eligibility.eligibleVersions.map((version) => (
                  <option key={version.versionId} value={version.versionId}>
                    Phiên bản {version.versionNumber}
                    {version.hasConfirmedFlight ? ' · có chuyến bay đã xác nhận' : ''}
                  </option>
                ))}
              </select>
              <FieldErrorMessage id="template-rating-version-error" message={versionError} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Phiên bản đã sử dụng: {eligibility.eligibleVersions[0]?.versionNumber}
            </p>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="template-rating-review">
              Nhận xét (không bắt buộc)
            </label>
            <Textarea
              aria-describedby={
                reviewError === undefined
                  ? 'template-rating-review-help'
                  : 'template-rating-review-help template-rating-review-error'
              }
              aria-invalid={reviewError === undefined ? undefined : true}
              id="template-rating-review"
              disabled={template.myReview?.moderationStatus === 'REMOVED'}
              maxLength={1500}
              placeholder="Chia sẻ trải nghiệm của bạn về lộ trình này..."
              {...form.register('reviewBody')}
            />
            {template.myReview?.moderationStatus === 'HIDDEN' ? (
              <p className="text-sm" role="status">
                Nhận xét này đang bị ẩn. Bạn có thể chỉnh sửa, nhưng chỉ quản trị viên có thể khôi
                phục hiển thị.
              </p>
            ) : template.myReview?.moderationStatus === 'REMOVED' ? (
              <p className="text-sm" role="status">
                Nhận xét đã bị gỡ bởi quản trị viên và không thể chỉnh sửa. Điểm sao của bạn vẫn
                được giữ.
              </p>
            ) : null}
            <div className="flex justify-between gap-3 text-xs text-muted-foreground">
              <p id="template-rating-review-help">
                Tập trung vào lộ trình, mức hữu ích và độ chính xác của mô tả.
              </p>
              <span aria-live="polite">{reviewLength} / 1500</span>
            </div>
            <FieldErrorMessage id="template-rating-review-error" message={reviewError} />
            {template.myReview === null && reviewLength > 0 ? (
              <p className="text-xs text-muted-foreground">
                Nhận xét sẽ hiển thị công khai cùng tên hiển thị của bạn. Bạn chịu trách nhiệm về
                nội dung đã gửi.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              pending={putMutation.isPending}
              pendingLabel="Đang lưu..."
              type="submit"
              variant="primary"
            >
              {template.myRating === null ? 'Gửi đánh giá' : 'Cập nhật đánh giá'}
            </Button>
            {template.myRating === null ? null : (
              <>
                {template.myReview === null ||
                template.myReview.moderationStatus === 'REMOVED' ? null : (
                  <Button onClick={() => setConfirmDeleteReview(true)} type="button">
                    <MessageSquareX aria-hidden="true" className="size-4" /> Xóa nhận xét
                  </Button>
                )}
                <Button onClick={() => setConfirmDelete(true)} type="button" variant="destructive">
                  <Trash2 aria-hidden="true" className="size-4" /> Xóa đánh giá
                </Button>
              </>
            )}
          </div>
        </form>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        Đánh giá là ý kiến chủ quan và không phải chứng nhận an toàn hoặc phê duyệt bay.
      </p>

      <ConfirmationDialog
        actionLabel="Xóa đánh giá"
        description={
          template.myReview === null
            ? 'Điểm đánh giá của bạn sẽ bị xóa và số liệu tổng hợp của mẫu sẽ được cập nhật.'
            : 'Điểm sao và nhận xét của bạn sẽ bị xóa. Số liệu tổng hợp của mẫu sẽ được cập nhật.'
        }
        intent="destructive"
        onConfirm={() => deleteMutation.mutate()}
        onOpenChange={setConfirmDelete}
        open={confirmDelete}
        pending={deleteMutation.isPending}
        pendingLabel="Đang xóa..."
        title="Xóa đánh giá mẫu?"
      >
        {deleteMutation.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {getFlightPlanTemplateErrorMessage(deleteMutation.error, 'remove-rating')}
          </p>
        ) : null}
      </ConfirmationDialog>

      <ConfirmationDialog
        actionLabel="Xóa nhận xét"
        description="Nhận xét của bạn sẽ bị xóa nhưng điểm sao vẫn được giữ lại."
        intent="destructive"
        onConfirm={() => deleteReviewMutation.mutate()}
        onOpenChange={setConfirmDeleteReview}
        open={confirmDeleteReview}
        pending={deleteReviewMutation.isPending}
        pendingLabel="Đang xóa..."
        title="Xóa nhận xét của bạn?"
      >
        {deleteReviewMutation.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {getFlightPlanTemplateErrorMessage(deleteReviewMutation.error, 'remove-review')}
          </p>
        ) : null}
      </ConfirmationDialog>
    </section>
  );
}

export function FlightPlanTemplateRatingPanel({
  template,
}: Readonly<{ template: RatingPanelTemplate }>) {
  const eligibility = template.ratingEligibility;
  if (eligibility !== undefined && eligibility !== null) {
    return <FlightPlanTemplateRatingEditor eligibility={eligibility} template={template} />;
  }

  return (
    <section aria-labelledby="template-rating-heading" className="border-y py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold" id="template-rating-heading">
            Đánh giá mẫu
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Đánh giá mức hữu ích của lộ trình và chia sẻ trải nghiệm nếu bạn muốn.
          </p>
        </div>
        <p className="text-sm font-medium">
          {template.averageRating === null
            ? 'Chưa có đánh giá'
            : `${template.averageRating.toLocaleString('vi-VN', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}/5 từ ${template.ratingCount} lượt · ${template.reviewCount} nhận xét`}
        </p>
      </div>
      <p className="mt-4 text-sm" role="status">
        Chưa thể tải trạng thái đánh giá. Hãy tải lại trang.
      </p>
      <p className="mt-4 text-xs text-muted-foreground">
        Đánh giá là ý kiến chủ quan và không phải chứng nhận an toàn hoặc phê duyệt bay.
      </p>
    </section>
  );
}
