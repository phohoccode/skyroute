'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeft, CircleAlert, Globe2, GlobeLock, Play, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { StatusBadge } from '@web/components/status/status-badge';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { Button, buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles, Input, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  archiveFlightPlanTemplate,
  flightPlanTemplateQueryKeys,
  getFlightPlanTemplate,
  publishFlightPlanTemplate,
  unpublishFlightPlanTemplate,
  updateFlightPlanTemplate,
} from '../api/flight-plan-template-api';
import {
  cancelTemplateDetail,
  invalidateTemplateLifecycle,
  invalidateTemplateMetadata,
  mergeTemplateDetailResponse,
} from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import { flightPlanTemplateStatusPresentations } from '../template-status-presentation';
import {
  formatTemplateDistance,
  formatTemplateDuration,
  templateCategoryLabels,
} from '../template-discovery';
import type { FlightPlanTemplateAction } from '../errors/flight-plan-template-error-messages';
import {
  flightPlanTemplateMetadataSchema,
  flightPlanTemplateCategories,
  type FlightPlanTemplateMetadataValues,
} from '../validation/flight-plan-template-schemas';
import { FlightPlanTemplateRoutePreview } from './flight-plan-template-route-preview';
import { FlightPlanTemplateMetrics } from './flight-plan-template-metrics';
import { FlightPlanTemplatePoiSection } from './flight-plan-template-poi';
import { FlightPlanTemplateSaveButton } from './flight-plan-template-save-button';
import { FlightPlanTemplateVersionPanel } from './flight-plan-template-version-panel';
import { FlightPlanTemplateMediaGallery } from './flight-plan-template-media-gallery';
import { FlightPlanTemplateMediaManager } from './flight-plan-template-media-manager';
import { FlightPlanTemplateRatingPanel } from './flight-plan-template-rating-panel';
import { FlightPlanTemplateReviewList } from './flight-plan-template-review-list';
import { FlightPlanTemplateReportDialog } from './flight-plan-template-report-dialog';

const linkButtonClassName = buttonStyles();
const primaryLinkClassName = buttonStyles({ variant: 'primary' });

type LifecycleAction = 'archive' | 'publish' | 'unpublish';

const lifecycleDialogContent: Readonly<
  Record<LifecycleAction, Readonly<{ actionLabel: string; description: string; title: string }>>
> = {
  publish: {
    actionLabel: 'Công bố mẫu',
    title: 'Công bố mẫu kế hoạch?',
    description:
      'Tên, mô tả, lộ trình và nội dung điểm nổi bật của mẫu sẽ được chia sẻ để người dùng SkyRoute khác có thể xem và dùng làm điểm bắt đầu.',
  },
  unpublish: {
    actionLabel: 'Hủy công bố',
    title: 'Hủy công bố mẫu?',
    description:
      'Người dùng khác sẽ không thể tìm thấy hoặc dùng mẫu cho kế hoạch mới. Kế hoạch đã tạo trước đó không bị thay đổi.',
  },
  archive: {
    actionLabel: 'Lưu trữ mẫu',
    title: 'Lưu trữ mẫu?',
    description:
      'Mẫu sẽ chuyển sang chỉ đọc và không thể dùng cho kế hoạch mới. Kế hoạch đã tạo trước đó không bị thay đổi.',
  },
};

export function FlightPlanTemplateDetailPage({ templateId }: Readonly<{ templateId: string }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [lifecycleAction, setLifecycleAction] = useState<LifecycleAction | null>(null);
  const form = useForm<FlightPlanTemplateMetadataValues>({
    defaultValues: { category: 'OTHER', name: '', description: '' },
    resolver: zodResolver(flightPlanTemplateMetadataSchema),
  });
  const templateQuery = useQuery({
    queryKey: flightPlanTemplateQueryKeys.detail(templateId),
    queryFn: ({ signal }) => getFlightPlanTemplate(request, templateId, signal),
  });
  useEffect(() => {
    if (templateQuery.data === undefined) return;
    form.reset({
      category: templateQuery.data.category,
      name: templateQuery.data.name,
      description: templateQuery.data.description ?? '',
    });
  }, [form, templateQuery.data]);
  const updateMutation = useMutation({
    mutationFn: (values: FlightPlanTemplateMetadataValues) =>
      updateFlightPlanTemplate(request, templateId, {
        category: values.category,
        name: values.name.trim(),
        description: values.description.trim().length === 0 ? null : values.description.trim(),
      }),
    onMutate: () => cancelTemplateDetail(queryClient, templateId),
    onSuccess: async (template) => {
      form.reset({
        category: template.category,
        name: template.name,
        description: template.description ?? '',
      });
      mergeTemplateDetailResponse(queryClient, template);
      await invalidateTemplateMetadata(queryClient, template.id);
    },
    onError: (error: unknown) =>
      form.setError('root', { message: getFlightPlanTemplateErrorMessage(error, 'update') }),
  });
  const lifecycleMutation = useMutation({
    mutationFn: (action: LifecycleAction) => {
      if (action === 'publish') return publishFlightPlanTemplate(request, templateId);
      if (action === 'unpublish') return unpublishFlightPlanTemplate(request, templateId);
      return archiveFlightPlanTemplate(request, templateId);
    },
    onMutate: () => cancelTemplateDetail(queryClient, templateId),
    onSuccess: async (template) => {
      setLifecycleAction(null);
      mergeTemplateDetailResponse(queryClient, template);
      await invalidateTemplateLifecycle(queryClient, template.id);
    },
  });
  const formErrorMessage = form.formState.errors.root?.message?.trim();
  const nameError = form.formState.errors.name?.message;
  const descriptionError = form.formState.errors.description?.message;

  if (templateQuery.isLoading) {
    return <DetailSkeleton label="Đang tải mẫu kế hoạch" withMap />;
  }
  if (templateQuery.isError || templateQuery.data === undefined) {
    return (
      <section className="mx-auto max-w-4xl" role="alert">
        <h1 className="text-2xl font-semibold">Không thể tải mẫu kế hoạch</h1>
        <p className="mt-2 flex gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden="true" className="size-4" />
          {getFlightPlanTemplateErrorMessage(templateQuery.error, 'load-detail')}
        </p>
        <Button className="mt-4" onClick={() => void templateQuery.refetch()}>
          <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
        </Button>
      </section>
    );
  }

  const template = templateQuery.data;
  const canUse =
    template.status === 'PUBLISHED' || (template.isOwner && template.status === 'DRAFT');
  const lifecycleDialog = lifecycleAction === null ? null : lifecycleDialogContent[lifecycleAction];
  return (
    <section aria-labelledby="template-detail-heading" className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div>
          <Link
            className="text-sm text-muted-foreground hover:underline"
            href="/flight-plan-templates"
          >
            <ArrowLeft aria-hidden="true" className="mr-1 inline size-4" /> Mẫu kế hoạch
          </Link>
          <h1 className="mt-2 text-2xl font-semibold" id="template-detail-heading">
            {template.name}
          </h1>
          {template.status === 'PUBLISHED' ? (
            <p className="mt-1 break-words text-sm text-muted-foreground">
              Bởi {template.author.displayName}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge presentation={flightPlanTemplateStatusPresentations[template.status]} />
            <p className="text-sm text-muted-foreground">
              Phiên bản {template.versionNumber} lưu {template.waypointCount} điểm lộ trình và{' '}
              {template.poiCount} điểm nổi bật.
            </p>
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <div>
              <dt className="sr-only">Danh mục</dt>
              <dd>{templateCategoryLabels[template.category]}</dd>
            </div>
            <div>
              <dt className="sr-only">Địa điểm</dt>
              <dd>{template.location?.label ?? 'Chưa xác định địa điểm'}</dd>
            </div>
            <div>
              <dt className="sr-only">Khoảng cách</dt>
              <dd>{formatTemplateDistance(template.routeSummary.distanceMeters)}</dd>
            </div>
            <div>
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
          <p className="mt-2 max-w-3xl text-xs text-muted-foreground">
            Chỉ số chuyến bay đã xác nhận cho biết có kế hoạch tạo từ mẫu này với nhật ký được xác
            nhận trên SkyRoute. Đây không phải chứng nhận an toàn hoặc phê duyệt bay.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <FlightPlanTemplateSaveButton template={template} />
          {template.isOwner || template.status !== 'PUBLISHED' ? null : (
            <FlightPlanTemplateReportDialog templateId={template.id} />
          )}
          {canUse ? (
            <Link
              className={primaryLinkClassName}
              href={`/flight-plan-templates/${template.id}/use`}
            >
              <Play aria-hidden="true" className="size-4" /> Dùng mẫu
            </Link>
          ) : null}
          {!template.isOwner || template.status !== 'DRAFT' ? null : (
            <button
              className={linkButtonClassName}
              onClick={() => setLifecycleAction('publish')}
              type="button"
            >
              <Globe2 aria-hidden="true" className="size-4" /> Công bố
            </button>
          )}
          {!template.isOwner || template.status !== 'PUBLISHED' ? null : (
            <button
              className={linkButtonClassName}
              onClick={() => setLifecycleAction('unpublish')}
              type="button"
            >
              <GlobeLock aria-hidden="true" className="size-4" /> Hủy công bố
            </button>
          )}
          {!template.isOwner ||
          (template.status !== 'DRAFT' && template.status !== 'PUBLISHED') ? null : (
            <button
              className={linkButtonClassName}
              onClick={() => setLifecycleAction('archive')}
              type="button"
            >
              <Archive aria-hidden="true" className="size-4" /> Lưu trữ
            </button>
          )}
        </div>
      </header>

      {template.isOwner && template.status === 'HIDDEN' ? (
        <div className="border-l-4 border-l-warning bg-muted/40 p-4" role="status">
          <p className="font-medium">Mẫu đang bị ẩn khỏi thư viện công khai.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {template.moderation?.reason ??
              'Hãy rà soát nội dung. Chỉ quản trị viên có thể khôi phục mẫu.'}
          </p>
        </div>
      ) : null}

      {template.isOwner ? null : (
        <div className="border-l-4 border-l-primary bg-muted/40 p-4 text-sm">
          <p className="font-medium">Mẫu công khai chỉ là điểm bắt đầu.</p>
          <p className="mt-1 text-muted-foreground">
            Hãy chọn drone, pin và thời gian của bạn, kiểm tra lại lộ trình và chạy phân tích mới
            trước chuyến bay.
          </p>
        </div>
      )}

      <FlightPlanTemplateRatingPanel template={template} />

      {template.status !== 'PUBLISHED' ? null : (
        <FlightPlanTemplateReviewList
          myReviewId={template.myReview?.id}
          reviewCount={template.reviewCount}
          templateId={template.id}
        />
      )}

      {template.isOwner ? (
        <FlightPlanTemplateMediaManager template={template} />
      ) : (
        <FlightPlanTemplateMediaGallery gallery={template.gallery} />
      )}

      <FlightPlanTemplateRoutePreview template={template} />

      <FlightPlanTemplatePoiSection waypoints={template.waypoints} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="overflow-x-auto border-y">
          <table className="w-full min-w-[42rem] text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Điểm</th>
                <th className="p-3">Tọa độ</th>
                <th className="p-3">Độ cao</th>
                <th className="p-3">Tốc độ</th>
                <th className="p-3">Hover</th>
              </tr>
            </thead>
            <tbody>
              {template.waypoints.map((waypoint) => (
                <tr className="border-b last:border-b-0" key={waypoint.id}>
                  <td className="p-3">
                    {waypoint.type === 'HOME' ? 'Điểm xuất phát' : `Điểm ${waypoint.order}`}
                  </td>
                  <td className="p-3 tabular-nums">
                    {waypoint.latitude.toFixed(6)}, {waypoint.longitude.toFixed(6)}
                  </td>
                  <td className="p-3">{Number(waypoint.altitudeMeters)} m</td>
                  <td className="p-3">{Number(waypoint.speedMps)} m/s</td>
                  <td className="p-3">{Number(waypoint.hoverSeconds)} giây</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {template.isOwner && template.status !== 'ARCHIVED' && template.status !== 'HIDDEN' ? (
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}
          >
            <h2 className="text-lg font-semibold">Thông tin mẫu</h2>
            {formErrorMessage ? <FormLevelError>{formErrorMessage}</FormLevelError> : null}
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="template-detail-category">
                Danh mục
              </label>
              <select
                className={fieldControlStyles()}
                id="template-detail-category"
                {...form.register('category')}
              >
                {flightPlanTemplateCategories.map((category) => (
                  <option key={category.value} value={category.value}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="template-detail-name">
                Tên mẫu
              </label>
              <Input
                aria-describedby={
                  nameError === undefined ? undefined : 'template-detail-name-error'
                }
                aria-invalid={nameError === undefined ? undefined : true}
                id="template-detail-name"
                maxLength={160}
                {...form.register('name')}
              />
              <FieldErrorMessage id="template-detail-name-error" message={nameError} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="template-detail-description">
                Mô tả
              </label>
              <Textarea
                aria-describedby={
                  descriptionError === undefined ? undefined : 'template-detail-description-error'
                }
                aria-invalid={descriptionError === undefined ? undefined : true}
                id="template-detail-description"
                maxLength={1000}
                {...form.register('description')}
              />
              <FieldErrorMessage
                id="template-detail-description-error"
                message={descriptionError}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Pin dự phòng mặc định: {Number(template.reservePercent)}%
            </p>
            <Button
              pending={updateMutation.isPending}
              pendingLabel="Đang lưu..."
              type="submit"
              variant="primary"
            >
              Lưu thông tin
            </Button>
          </form>
        ) : (
          <aside className="space-y-3 border-l pl-5">
            <h2 className="text-lg font-semibold">Thông tin mẫu</h2>
            <p className="text-sm text-muted-foreground">
              {template.description ?? 'Không có mô tả.'}
            </p>
            <p className="text-sm text-muted-foreground">
              Pin dự phòng mặc định: {Number(template.reservePercent)}%
            </p>
          </aside>
        )}
      </div>

      {template.isOwner && template.status !== 'ARCHIVED' && template.status !== 'HIDDEN' ? (
        <FlightPlanTemplateVersionPanel template={template} />
      ) : null}

      {lifecycleDialog === null || lifecycleAction === null ? null : (
        <ConfirmationDialog
          actionLabel={lifecycleDialog.actionLabel}
          description={lifecycleDialog.description}
          intent={lifecycleAction === 'archive' ? 'destructive' : 'default'}
          onConfirm={() => lifecycleMutation.mutate(lifecycleAction)}
          onOpenChange={(open) => !open && setLifecycleAction(null)}
          open
          pending={lifecycleMutation.isPending}
          pendingLabel="Đang xử lý..."
          title={`${lifecycleDialog.title.replace('?', '')} ${template.name}?`}
        >
          {lifecycleMutation.isError ? (
            <p className="text-sm text-destructive" role="alert">
              {getFlightPlanTemplateErrorMessage(
                lifecycleMutation.error,
                lifecycleAction as FlightPlanTemplateAction,
              )}
            </p>
          ) : null}
        </ConfirmationDialog>
      )}
    </section>
  );
}
