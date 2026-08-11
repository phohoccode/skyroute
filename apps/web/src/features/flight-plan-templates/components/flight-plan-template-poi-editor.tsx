'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { fieldControlStyles, Input, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  flightPlanTemplateQueryKeys,
  updateFlightPlanTemplateWaypointPoi,
} from '../api/flight-plan-template-api';
import { invalidateTemplateWaypointPoi } from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type {
  FlightPlanTemplatePoi,
  FlightPlanTemplatePoiType,
  FlightPlanTemplateVersion,
  FlightPlanTemplateWaypoint,
} from '../types';
import {
  flightPlanTemplatePoiSchema,
  type FlightPlanTemplatePoiValues,
} from '../validation/flight-plan-template-schemas';
import { FlightPlanTemplatePoiLabel, templatePoiPresentations } from './flight-plan-template-poi';
import { FlightPlanTemplateRoutePreview } from './flight-plan-template-route-preview';

const poiTypes = Object.entries(templatePoiPresentations) as readonly [
  FlightPlanTemplatePoiType,
  (typeof templatePoiPresentations)[FlightPlanTemplatePoiType],
][];

type PoiMutationInput = Readonly<{
  poi: FlightPlanTemplatePoi | null;
  waypointId: string;
}>;

export function FlightPlanTemplatePoiEditor({
  templateId,
  version,
}: Readonly<{ templateId: string; version: FlightPlanTemplateVersion }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [selectedWaypointId, setSelectedWaypointId] = useState(version.waypoints[0]?.id ?? null);
  const [editingWaypointId, setEditingWaypointId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const form = useForm<FlightPlanTemplatePoiValues>({
    defaultValues: { description: '', title: '', type: 'VIDEO' },
    resolver: zodResolver(flightPlanTemplatePoiSchema),
  });
  const mutation = useMutation({
    mutationFn: ({ poi, waypointId }: PoiMutationInput) =>
      updateFlightPlanTemplateWaypointPoi(request, templateId, version.id, waypointId, { poi }),
    onSuccess: async (updated, variables) => {
      queryClient.setQueryData(
        flightPlanTemplateQueryKeys.version(templateId, version.id),
        updated,
      );
      setEditingWaypointId(null);
      setFeedback(
        variables.poi === null ? 'Đã xóa thông tin điểm nổi bật.' : 'Đã cập nhật điểm nổi bật.',
      );
      await invalidateTemplateWaypointPoi(queryClient, templateId, version.id);
    },
    onError: (error: unknown) =>
      form.setError('root', {
        message: getFlightPlanTemplateErrorMessage(error, 'update-poi'),
      }),
  });
  const selectedWaypoint =
    version.waypoints.find((waypoint) => waypoint.id === selectedWaypointId) ??
    version.waypoints[0] ??
    null;
  const editingWaypoint =
    version.waypoints.find((waypoint) => waypoint.id === editingWaypointId) ?? null;

  function openEditor(waypoint: FlightPlanTemplateWaypoint): void {
    setFeedback(null);
    setSelectedWaypointId(waypoint.id);
    setEditingWaypointId(waypoint.id);
    form.reset({
      description: waypoint.poi?.description ?? '',
      title: waypoint.poi?.title ?? '',
      type: waypoint.poi?.type ?? 'VIDEO',
    });
  }

  return (
    <section aria-labelledby={`template-poi-editor-${version.id}`} className="space-y-4">
      <div>
        <h4 className="font-medium" id={`template-poi-editor-${version.id}`}>
          Điểm nổi bật của phiên bản {version.versionNumber}
        </h4>
        <p className="mt-1 text-sm text-muted-foreground">
          {version.isPending
            ? 'Chọn một điểm để thêm hướng dẫn nội dung. Tọa độ và lộ trình không thay đổi.'
            : 'Phiên bản này chỉ đọc. Hãy tạo phiên bản mới để thay đổi điểm nổi bật.'}
        </p>
      </div>
      {feedback === null ? null : (
        <p className="text-sm text-muted-foreground" role="status">
          {feedback}
        </p>
      )}
      <FlightPlanTemplateRoutePreview
        onSelectWaypoint={setSelectedWaypointId}
        selectedWaypointId={selectedWaypoint?.id ?? null}
        template={version}
      />
      <ol className="grid gap-2 sm:grid-cols-2" aria-label="Điểm hành trình của phiên bản">
        {version.waypoints.map((waypoint) => (
          <li
            className="min-w-0 border p-3 data-[selected=true]:border-primary"
            data-selected={waypoint.id === selectedWaypoint?.id}
            key={waypoint.id}
          >
            <button
              aria-pressed={waypoint.id === selectedWaypoint?.id}
              className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setSelectedWaypointId(waypoint.id)}
              type="button"
            >
              <span className="block break-words text-sm font-medium">
                {waypoint.poi?.title ??
                  (waypoint.type === 'HOME' ? 'Điểm xuất phát' : `Điểm ${waypoint.order}`)}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {waypoint.type === 'HOME' ? 'Điểm xuất phát' : `Điểm ${waypoint.order}`}
              </span>
            </button>
            {waypoint.poi === null ? (
              <p className="mt-2 text-xs text-muted-foreground">Không đánh dấu là điểm nổi bật</p>
            ) : (
              <div className="mt-2 space-y-2">
                <FlightPlanTemplatePoiLabel poi={waypoint.poi} />
                {waypoint.poi.description === null ? null : (
                  <p className="break-words text-xs text-muted-foreground">
                    {waypoint.poi.description}
                  </p>
                )}
              </div>
            )}
            {!version.isPending ? null : (
              <Button className="mt-3" onClick={() => openEditor(waypoint)} size="sm">
                <Pencil aria-hidden="true" className="size-3.5" /> Chỉnh sửa
              </Button>
            )}
          </li>
        ))}
      </ol>

      <Dialog
        onOpenChange={(open) => {
          if (mutation.isPending) return;
          if (!open) setEditingWaypointId(null);
        }}
        open={editingWaypoint !== null}
      >
        <DialogContent closeDisabled={mutation.isPending}>
          <DialogHeader>
            <DialogTitle>Chỉnh điểm nổi bật</DialogTitle>
            <DialogDescription>
              Thông tin này sẽ được chia sẻ khi phiên bản được phát hành. Không nhập dữ liệu riêng
              tư hoặc nhạy cảm.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={form.handleSubmit((values) => {
              if (editingWaypoint === null) return;
              mutation.mutate({
                poi: {
                  description:
                    values.description.trim().length === 0 ? null : values.description.trim(),
                  title: values.title.trim(),
                  type: values.type,
                },
                waypointId: editingWaypoint.id,
              });
            })}
          >
            <DialogBody className="space-y-4">
              {form.formState.errors.root?.message === undefined ? null : (
                <FormLevelError>{form.formState.errors.root.message}</FormLevelError>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="template-poi-type">
                  Loại điểm
                </label>
                <select
                  className={fieldControlStyles()}
                  id="template-poi-type"
                  {...form.register('type')}
                >
                  {poiTypes.map(([value, presentation]) => (
                    <option key={value} value={value}>
                      {presentation.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="template-poi-title">
                  Tên điểm
                </label>
                <Input
                  aria-describedby={
                    form.formState.errors.title === undefined
                      ? undefined
                      : 'template-poi-title-error'
                  }
                  aria-invalid={form.formState.errors.title === undefined ? undefined : true}
                  id="template-poi-title"
                  maxLength={160}
                  {...form.register('title')}
                />
                <FieldErrorMessage
                  id="template-poi-title-error"
                  message={form.formState.errors.title?.message}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="template-poi-description">
                  Gợi ý
                </label>
                <Textarea
                  aria-describedby={
                    form.formState.errors.description === undefined
                      ? undefined
                      : 'template-poi-description-error'
                  }
                  aria-invalid={form.formState.errors.description === undefined ? undefined : true}
                  id="template-poi-description"
                  maxLength={1000}
                  {...form.register('description')}
                />
                <FieldErrorMessage
                  id="template-poi-description-error"
                  message={form.formState.errors.description?.message}
                />
              </div>
            </DialogBody>
            <DialogFooter>
              {editingWaypoint?.poi === null ? null : (
                <Button
                  disabled={mutation.isPending}
                  onClick={() => {
                    if (editingWaypoint === null) return;
                    mutation.mutate({ poi: null, waypointId: editingWaypoint.id });
                  }}
                  type="button"
                >
                  Bỏ đánh dấu
                </Button>
              )}
              <Button
                disabled={mutation.isPending}
                onClick={() => setEditingWaypointId(null)}
                type="button"
              >
                Hủy
              </Button>
              <Button
                pending={mutation.isPending}
                pendingLabel="Đang lưu..."
                type="submit"
                variant="primary"
              >
                Lưu điểm nổi bật
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
