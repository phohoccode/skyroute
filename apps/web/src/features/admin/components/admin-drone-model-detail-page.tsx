'use client';

import { Archive, ArrowLeft, CopyPlus, Send } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  changeAdminDroneModel,
  createAdminDroneModelVersion,
  getAdminDroneModel,
  getAdminErrorMessage,
  getAdminFieldError,
  updateAdminDroneModel,
  type AdminDroneModel,
  type DroneModelInput,
} from '@web/features/admin/api/admin-api';
import { AdminDroneModelForm } from '@web/features/admin/components/admin-drone-model-form';
import {
  buttonClass,
  cautionButtonClass,
  EffectiveWindowBadge,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { droneQueryKeys } from '@web/features/drones/api/drone-api';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { FormField } from '@web/components/shared/form-validation';

type LifecycleAction = 'archive' | 'publish' | 'version';

export function AdminDroneModelDetailPage({ modelId }: Readonly<{ modelId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<LifecycleAction | null>(null);
  const [version, setVersion] = useState(1);
  const versionError =
    Number.isInteger(version) && version >= 1
      ? undefined
      : 'Phiên bản mới phải là số nguyên lớn hơn 0.';
  const model = useQuery({
    queryKey: adminKeys.model(modelId),
    queryFn: () => getAdminDroneModel(request, modelId),
  });
  const update = useMutation({
    mutationFn: ({ input, value }: { input: DroneModelInput; value: AdminDroneModel }) =>
      updateAdminDroneModel(request, value, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData(adminKeys.model(modelId), updated);
      await queryClient.invalidateQueries({ queryKey: adminKeys.models() });
    },
  });
  const lifecycle = useMutation({
    mutationFn: ({ selected, value }: { selected: LifecycleAction; value: AdminDroneModel }) =>
      selected === 'version'
        ? createAdminDroneModelVersion(request, value, version)
        : changeAdminDroneModel(request, value, selected),
    onSuccess: async (updated, variables) => {
      setAction(null);
      await queryClient.invalidateQueries({ queryKey: adminKeys.models() });
      if (variables.selected === 'version')
        queryClient.setQueryData(adminKeys.model(updated.id), updated);
      else queryClient.setQueryData(adminKeys.model(modelId), updated);
      if (variables.selected === 'publish' || variables.selected === 'archive')
        await queryClient.invalidateQueries({ queryKey: droneQueryKeys.models });
      focusMainHeadingAfterDialogClose();
    },
  });
  if (state.status !== 'authenticated') return null;
  if (model.isLoading) return <DetailSkeleton label="Đang tải mẫu drone" />;
  if (model.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={model.error}
        onRetry={() => void model.refetch()}
        resourceName="mẫu drone"
      />
    );
  const value = model.data;
  if (value === undefined) return <DetailSkeleton label="Đang tải mẫu drone" />;
  const draft = value.status === 'DRAFT';
  return (
    <section>
      <Link className={buttonClass} href="/admin/drone-models">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Mẫu drone
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Phiên bản danh mục #{value.id}</p>
          <h1 className="text-2xl font-semibold">
            {value.manufacturer} {value.modelName} v{value.version}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={value.status} />
          <EffectiveWindowBadge effectiveFrom={value.effectiveAt} effectiveUntil={null} />
        </div>
      </div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-y py-6 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đã phát hành</dt>
          <dd className="mt-1 text-sm">{formatDate(value.publishedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đang có hiệu lực</dt>
          <dd className="mt-1 text-sm">{formatDate(value.effectiveAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đã lưu trữ</dt>
          <dd className="mt-1 text-sm">{formatDate(value.archivedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đã cập nhật</dt>
          <dd className="mt-1 text-sm">{formatDate(value.updatedAt)}</dd>
        </div>
      </dl>
      <div className="mt-6 flex flex-wrap gap-2">
        {draft ? (
          <button
            className={primaryButtonClass}
            onClick={() => {
              lifecycle.reset();
              setAction('publish');
            }}
          >
            <Send aria-hidden="true" className="size-4" />
            Phát hành
          </button>
        ) : (
          <button
            className={primaryButtonClass}
            onClick={() => {
              setVersion(value.version + 1);
              lifecycle.reset();
              setAction('version');
            }}
          >
            <CopyPlus aria-hidden="true" className="size-4" />
            Tạo phiên bản mới
          </button>
        )}
        {value.status !== 'ARCHIVED' ? (
          <button
            className={cautionButtonClass}
            onClick={() => {
              lifecycle.reset();
              setAction('archive');
            }}
          >
            <Archive aria-hidden="true" className="size-4" />
            Lưu trữ
          </button>
        ) : null}
      </div>
      <div className="mt-8">
        <h2 className="text-lg font-semibold">Thông số</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {draft
            ? 'Có thể chỉnh sửa thông số bản nháp cho đến khi phát hành.'
            : 'Phiên bản đã phát hành và lưu trữ chỉ có thể đọc. Hãy tạo phiên bản mới để thay đổi thông số.'}
        </p>
        <div className="mt-5 max-w-3xl">
          {draft ? (
            <AdminDroneModelForm
              model={value}
              pending={update.isPending}
              serverError={update.isError ? update.error : undefined}
              submit={(input) => update.mutate({ input, value })}
            />
          ) : (
            <dl className="grid gap-4 border-y py-5 sm:grid-cols-2">
              <Spec label="Khối lượng" unit="kg" value={value.weightKg} />
              <Spec label="Tốc độ hành trình" unit="m/s" value={value.cruiseSpeedMps} />
              <Spec label="Tốc độ tối đa" unit="m/s" value={value.maxSpeedMps} />
              <Spec label="Tốc độ gió tối đa" unit="m/s" value={value.maxWindSpeedMps} />
              <Spec
                label="Thời gian bay danh định"
                unit="phút"
                value={value.nominalFlightMinutes}
              />
            </dl>
          )}
          {update.isError ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(update.error)}
            </p>
          ) : null}
        </div>
      </div>
      {action ? (
        <ConfirmationDialog
          actionDisabled={action === 'version' && versionError !== undefined}
          actionLabel={
            action === 'version'
              ? 'Tạo phiên bản nháp'
              : action === 'publish'
                ? 'Phát hành mẫu drone'
                : 'Lưu trữ mẫu drone'
          }
          description={
            action === 'publish'
              ? 'Phiên bản sẽ khả dụng cho lựa chọn drone mới. Tham chiếu lịch sử không thay đổi.'
              : action === 'archive'
                ? 'Phiên bản sẽ không còn được cung cấp cho lựa chọn mới. Drone và kế hoạch bay hiện có vẫn giữ tham chiếu.'
                : 'Tạo một bản nháp mới từ phiên bản hiện tại mà không làm thay đổi các báo cáo cũ.'
          }
          intent={action === 'archive' ? 'caution' : 'default'}
          onConfirm={() => lifecycle.mutate({ selected: action, value })}
          onOpenChange={(open) => !open && setAction(null)}
          open
          pending={lifecycle.isPending}
          pendingLabel={
            action === 'version'
              ? 'Đang tạo phiên bản...'
              : action === 'publish'
                ? 'Đang phát hành...'
                : 'Đang lưu trữ...'
          }
          title={
            action === 'publish'
              ? `Phát hành ${value.manufacturer} ${value.modelName} v${value.version}?`
              : action === 'archive'
                ? `Lưu trữ ${value.manufacturer} ${value.modelName} v${value.version}?`
                : 'Tạo phiên bản mới'
          }
        >
          {action === 'version' ? (
            <FormField
              id="drone-model-new-version"
              label="Phiên bản mới"
              error={
                versionError ??
                (lifecycle.isError
                  ? (getAdminFieldError(lifecycle.error, 'drone-model-version')?.message ??
                    undefined)
                  : undefined)
              }
            >
              <input
                className={`${inputClass} mt-1`}
                min="1"
                onChange={(event) => {
                  setVersion(Number(event.target.value));
                  lifecycle.reset();
                }}
                type="number"
                value={version}
              />
            </FormField>
          ) : null}
          {lifecycle.isError &&
          getAdminFieldError(lifecycle.error, 'drone-model-version') === null ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(lifecycle.error)}
            </p>
          ) : null}
        </ConfirmationDialog>
      ) : null}
    </section>
  );
}

function Spec({ label, unit, value }: Readonly<{ label: string; unit: string; value: string }>) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">
        {value} {unit}
      </dd>
    </div>
  );
}
