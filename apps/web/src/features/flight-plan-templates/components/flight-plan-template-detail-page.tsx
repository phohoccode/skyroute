'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CircleAlert, Play, RefreshCw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { Button, buttonStyles } from '@web/components/ui/button';
import { Input, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  deleteFlightPlanTemplate,
  flightPlanTemplateQueryKeys,
  getFlightPlanTemplate,
  updateFlightPlanTemplate,
} from '../api/flight-plan-template-api';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import {
  flightPlanTemplateMetadataSchema,
  type FlightPlanTemplateMetadataValues,
} from '../validation/flight-plan-template-schemas';
import { FlightPlanTemplateRoutePreview } from './flight-plan-template-route-preview';

const linkButtonClassName = buttonStyles();
const primaryLinkClassName = buttonStyles({ variant: 'primary' });

export function FlightPlanTemplateDetailPage({ templateId }: Readonly<{ templateId: string }>) {
  const { request } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const form = useForm<FlightPlanTemplateMetadataValues>({
    defaultValues: { name: '', description: '' },
    resolver: zodResolver(flightPlanTemplateMetadataSchema),
  });
  const templateQuery = useQuery({
    queryKey: flightPlanTemplateQueryKeys.detail(templateId),
    queryFn: () => getFlightPlanTemplate(request, templateId),
  });
  useEffect(() => {
    if (templateQuery.data === undefined) return;
    form.reset({
      name: templateQuery.data.name,
      description: templateQuery.data.description ?? '',
    });
  }, [form, templateQuery.data]);
  const updateMutation = useMutation({
    mutationFn: (values: FlightPlanTemplateMetadataValues) =>
      updateFlightPlanTemplate(request, templateId, {
        name: values.name.trim(),
        description: values.description.trim().length === 0 ? null : values.description.trim(),
      }),
    onSuccess: async (template) => {
      form.reset({ name: template.name, description: template.description ?? '' });
      queryClient.setQueryData(flightPlanTemplateQueryKeys.detail(template.id), template);
      await queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.all });
    },
    onError: (error: unknown) =>
      form.setError('root', { message: getFlightPlanTemplateErrorMessage(error, 'update') }),
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteFlightPlanTemplate(request, templateId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.all });
      router.replace('/flight-plan-templates');
    },
  });
  const formErrorMessage = form.formState.errors.root?.message?.trim();
  const nameError = form.formState.errors.name?.message;
  const descriptionError = form.formState.errors.description?.message;

  if (templateQuery.isLoading) {
    return <p role="status">Đang tải mẫu kế hoạch...</p>;
  }
  if (templateQuery.isError || templateQuery.data === undefined) {
    return (
      <section className="mx-auto max-w-4xl" role="alert">
        <h1 className="text-2xl font-semibold">Không thể tải mẫu kế hoạch</h1>
        <p className="mt-2 flex gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden="true" className="size-4" />
          {getFlightPlanTemplateErrorMessage(templateQuery.error, 'load')}
        </p>
        <Button className="mt-4" onClick={() => void templateQuery.refetch()}>
          <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
        </Button>
      </section>
    );
  }

  const template = templateQuery.data;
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
          <p className="mt-1 text-sm text-muted-foreground">
            Snapshot chỉ đọc gồm {template.waypointCount} điểm lộ trình.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={primaryLinkClassName} href={`/flight-plan-templates/${template.id}/use`}>
            <Play aria-hidden="true" className="size-4" /> Dùng mẫu
          </Link>
          <button className={linkButtonClassName} onClick={() => setDeleteOpen(true)} type="button">
            <Trash2 aria-hidden="true" className="size-4" /> Xóa
          </button>
        </div>
      </header>

      <FlightPlanTemplateRoutePreview template={template} />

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

        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}
        >
          <h2 className="text-lg font-semibold">Thông tin mẫu</h2>
          {formErrorMessage ? <FormLevelError>{formErrorMessage}</FormLevelError> : null}
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="template-detail-name">
              Tên mẫu
            </label>
            <Input
              aria-describedby={nameError === undefined ? undefined : 'template-detail-name-error'}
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
            <FieldErrorMessage id="template-detail-description-error" message={descriptionError} />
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
      </div>

      <ConfirmationDialog
        actionLabel="Xóa mẫu"
        description="Mẫu sẽ không còn dùng được. Kế hoạch đã tạo trước đó không bị thay đổi."
        intent="destructive"
        onConfirm={() => deleteMutation.mutate()}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        pending={deleteMutation.isPending}
        pendingLabel="Đang xóa..."
        title={`Xóa mẫu ${template.name}?`}
      >
        {deleteMutation.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {getFlightPlanTemplateErrorMessage(deleteMutation.error, 'delete')}
          </p>
        ) : null}
      </ConfirmationDialog>
    </section>
  );
}
