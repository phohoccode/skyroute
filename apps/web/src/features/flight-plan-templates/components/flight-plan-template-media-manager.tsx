'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ImageOff, Pencil, Star, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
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
import { FileDropzone } from '@web/components/ui/file-dropzone';
import { Input, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  removeFlightPlanTemplateMedia,
  reorderFlightPlanTemplateMedia,
  setFlightPlanTemplateCover,
  updateFlightPlanTemplateMedia,
  uploadFlightPlanTemplateMedia,
} from '../api/flight-plan-template-api';
import {
  invalidateTemplateMediaDetail,
  invalidateTemplateMediaPresentation,
} from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplate, FlightPlanTemplateMedia } from '../types';
import {
  flightPlanTemplateMediaMetadataSchema,
  type FlightPlanTemplateMediaMetadataValues,
} from '../validation/flight-plan-template-schemas';

const acceptedImages = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
} as const;
const maxFileBytes = 8_388_608;
const maxImages = 8;

type SelectedUpload = Readonly<{ altText: string; file: File }>;
type MediaAction =
  | Readonly<{ kind: 'cover'; media: FlightPlanTemplateMedia }>
  | Readonly<{ kind: 'move'; mediaIds: readonly string[] }>
  | Readonly<{ kind: 'remove'; media: FlightPlanTemplateMedia }>;

export function FlightPlanTemplateMediaManager({
  template,
}: Readonly<{ template: FlightPlanTemplate }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [uploads, setUploads] = useState<readonly SelectedUpload[]>([]);
  const [editing, setEditing] = useState<FlightPlanTemplateMedia | null>(null);
  const [removing, setRemoving] = useState<FlightPlanTemplateMedia | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const mutable = template.status !== 'ARCHIVED';
  const remaining = Math.max(0, maxImages - template.gallery.length);
  const editForm = useForm<FlightPlanTemplateMediaMetadataValues>({
    defaultValues: { altText: '', caption: '' },
    resolver: zodResolver(flightPlanTemplateMediaMetadataSchema),
  });
  useEffect(() => {
    if (editing === null) return;
    editForm.reset({ altText: editing.altText, caption: editing.caption ?? '' });
  }, [editForm, editing]);

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (uploads.length === 0 || uploads.some((item) => item.altText.trim().length === 0)) {
        throw new Error('Mỗi ảnh cần có mô tả thay thế trước khi tải lên.');
      }
      for (const item of uploads) {
        await uploadFlightPlanTemplateMedia(request, template.id, {
          altText: item.altText.trim(),
          file: item.file,
        });
      }
    },
    onSuccess: async () => {
      setUploads([]);
      setUploadError(null);
      await invalidateTemplateMediaDetail(queryClient, template.id);
    },
    onError: (error: unknown) => {
      setUploadError(
        error instanceof Error && error.message.startsWith('Mỗi ảnh')
          ? error.message
          : getFlightPlanTemplateErrorMessage(error, 'upload-media'),
      );
    },
  });
  const editMutation = useMutation({
    mutationFn: (values: FlightPlanTemplateMediaMetadataValues) => {
      if (editing === null) throw new Error('No media selected');
      return updateFlightPlanTemplateMedia(request, template.id, editing.id, {
        altText: values.altText.trim(),
        caption: values.caption.trim().length === 0 ? null : values.caption.trim(),
      });
    },
    onSuccess: async () => {
      setEditing(null);
      await invalidateTemplateMediaDetail(queryClient, template.id);
    },
    onError: (error: unknown) =>
      editForm.setError('root', {
        message: getFlightPlanTemplateErrorMessage(error, 'update-media'),
      }),
  });
  const actionMutation = useMutation({
    mutationFn: async (action: MediaAction) => {
      if (action.kind === 'cover') {
        await setFlightPlanTemplateCover(request, template.id, action.media.id);
        return action.kind;
      }
      if (action.kind === 'move') {
        await reorderFlightPlanTemplateMedia(request, template.id, action.mediaIds);
        return action.kind;
      }
      await removeFlightPlanTemplateMedia(request, template.id, action.media.id);
      return action.kind;
    },
    onSuccess: async (kind) => {
      setRemoving(null);
      if (kind === 'move') await invalidateTemplateMediaDetail(queryClient, template.id);
      else await invalidateTemplateMediaPresentation(queryClient, template.id);
    },
  });

  const move = (index: number, delta: -1 | 1) => {
    const next = [...template.gallery];
    const destination = index + delta;
    if (destination < 0 || destination >= next.length) return;
    [next[index], next[destination]] = [next[destination]!, next[index]!];
    actionMutation.mutate({ kind: 'move', mediaIds: next.map((item) => item.id) });
  };

  return (
    <section aria-labelledby="template-media-manager-heading" className="space-y-4 border-y py-5">
      <div>
        <h2 className="text-lg font-semibold" id="template-media-manager-heading">
          Ảnh bìa và thư viện
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Ảnh được xử lý để loại bỏ metadata trước khi hiển thị. Tối đa {maxImages} ảnh.
        </p>
      </div>

      {!mutable || remaining === 0 ? null : (
        <div className="space-y-3">
          <FileDropzone
            accept={acceptedImages}
            acceptedFileLabel="ảnh JPEG, PNG hoặc WebP"
            disabled={uploadMutation.isPending}
            error={uploadError}
            files={uploads.map((item) => item.file)}
            id="template-media-upload"
            maxFiles={remaining}
            maxSizeBytes={maxFileBytes}
            onFilesSelected={(files) => {
              setUploadError(null);
              setUploads(files.map((file) => ({ altText: '', file })));
            }}
            onRemoveFile={(index) =>
              setUploads((items) => items.filter((_, itemIndex) => itemIndex !== index))
            }
            status={
              uploadMutation.isPending
                ? { kind: 'uploading', label: 'Đang xử lý và tải ảnh lên' }
                : undefined
            }
          />
          {uploads.map((item, index) => (
            <div className="space-y-2" key={`${item.file.name}-${item.file.lastModified}`}>
              <label className="text-sm font-medium" htmlFor={`template-upload-alt-${index}`}>
                Mô tả thay thế cho {item.file.name}
              </label>
              <Input
                id={`template-upload-alt-${index}`}
                maxLength={300}
                onChange={(event) =>
                  setUploads((items) =>
                    items.map((value, itemIndex) =>
                      itemIndex === index ? { ...value, altText: event.target.value } : value,
                    ),
                  )
                }
                value={item.altText}
              />
            </div>
          ))}
          {uploads.length === 0 ? null : (
            <Button
              onClick={() => uploadMutation.mutate()}
              pending={uploadMutation.isPending}
              pendingLabel="Đang tải ảnh..."
              type="button"
              variant="primary"
            >
              <Upload aria-hidden="true" className="size-4" /> Tải {uploads.length} ảnh
            </Button>
          )}
        </div>
      )}

      {template.gallery.length === 0 ? (
        <div className="flex items-center gap-2 border border-dashed p-4 text-sm text-muted-foreground">
          <ImageOff aria-hidden="true" className="size-5" /> Mẫu chưa có ảnh.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {template.gallery.map((media, index) => (
            <li className="border p-3" key={media.id}>
              <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt={media.altText}
                  className="size-full object-cover"
                  height={media.height}
                  loading="lazy"
                  src={media.url}
                  width={media.width}
                />
                {template.cover?.id === media.id ? (
                  <span className="absolute left-2 top-2 bg-background/95 px-2 py-1 text-xs font-medium">
                    Ảnh bìa
                  </span>
                ) : null}
              </div>
              <p className="mt-2 line-clamp-2 text-sm">{media.altText}</p>
              {mutable ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    aria-label="Sửa thông tin ảnh"
                    onClick={() => setEditing(media)}
                    size="icon"
                    title="Sửa thông tin ảnh"
                    type="button"
                    variant="outline"
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    aria-label="Đặt làm ảnh bìa"
                    disabled={template.cover?.id === media.id || actionMutation.isPending}
                    onClick={() => actionMutation.mutate({ kind: 'cover', media })}
                    size="icon"
                    title="Đặt làm ảnh bìa"
                    type="button"
                    variant="outline"
                  >
                    <Star aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    aria-label="Di chuyển ảnh sang trái"
                    disabled={index === 0 || actionMutation.isPending}
                    onClick={() => move(index, -1)}
                    size="icon"
                    title="Di chuyển sang trái"
                    type="button"
                    variant="outline"
                  >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    aria-label="Di chuyển ảnh sang phải"
                    disabled={index === template.gallery.length - 1 || actionMutation.isPending}
                    onClick={() => move(index, 1)}
                    size="icon"
                    title="Di chuyển sang phải"
                    type="button"
                    variant="outline"
                  >
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    aria-label="Xóa ảnh"
                    disabled={actionMutation.isPending}
                    onClick={() => setRemoving(media)}
                    size="icon"
                    title="Xóa ảnh"
                    type="button"
                    variant="destructive"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {actionMutation.isError ? (
        <p className="text-sm text-destructive" role="alert">
          {getFlightPlanTemplateErrorMessage(actionMutation.error, 'update-media')}
        </p>
      ) : null}

      <Dialog onOpenChange={(open) => !open && setEditing(null)} open={editing !== null}>
        <DialogContent closeDisabled={editMutation.isPending}>
          <DialogHeader>
            <DialogTitle>Chỉnh thông tin ảnh</DialogTitle>
            <DialogDescription>
              Alt text mô tả nội dung ảnh; chú thích là nội dung hiển thị tùy chọn.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={editForm.handleSubmit((values) => editMutation.mutate(values))}>
            <DialogBody className="space-y-4">
              {editForm.formState.errors.root?.message ? (
                <FormLevelError>{editForm.formState.errors.root.message}</FormLevelError>
              ) : null}
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="template-media-alt-text">
                  Mô tả thay thế
                </label>
                <Input
                  id="template-media-alt-text"
                  maxLength={300}
                  {...editForm.register('altText')}
                />
                <FieldErrorMessage
                  id="template-media-alt-text-error"
                  message={editForm.formState.errors.altText?.message}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="template-media-caption">
                  Chú thích
                </label>
                <Textarea
                  id="template-media-caption"
                  maxLength={1000}
                  {...editForm.register('caption')}
                />
                <FieldErrorMessage
                  id="template-media-caption-error"
                  message={editForm.formState.errors.caption?.message}
                />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button
                disabled={editMutation.isPending}
                onClick={() => setEditing(null)}
                type="button"
                variant="outline"
              >
                Hủy
              </Button>
              <Button
                pending={editMutation.isPending}
                pendingLabel="Đang lưu..."
                type="submit"
                variant="primary"
              >
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {removing === null ? null : (
        <ConfirmationDialog
          actionLabel="Xóa ảnh"
          description="Ảnh sẽ bị xóa khỏi thư viện. Nếu đây là ảnh bìa, mẫu sẽ trở về trạng thái không có ảnh bìa."
          intent="destructive"
          onConfirm={() => actionMutation.mutate({ kind: 'remove', media: removing })}
          onOpenChange={(open) => !open && setRemoving(null)}
          open
          pending={actionMutation.isPending}
          pendingLabel="Đang xóa..."
          title="Xóa ảnh khỏi mẫu?"
        />
      )}
    </section>
  );
}
