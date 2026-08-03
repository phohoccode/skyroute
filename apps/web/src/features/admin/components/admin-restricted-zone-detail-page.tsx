'use client';

import { Archive, ArrowLeft, CopyPlus, Pencil, Send } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  changeAdminRestrictedZone,
  createAdminRestrictedZoneVersion,
  getAdminErrorMessage,
  getAdminFieldError,
  getAdminRestrictedZone,
  previewAdminRestrictedZone,
  updateAdminRestrictedZone,
  type AdminRestrictedZone,
  type RestrictedZoneInput,
} from '@web/features/admin/api/admin-api';
import { AdminRestrictedZoneForm } from '@web/features/admin/components/admin-restricted-zone-form';
import {
  buttonClass,
  AdminDialog,
  cautionButtonClass,
  EffectiveWindowBadge,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { RestrictedZoneMapEditor } from '@web/features/admin/components/restricted-zone-map-editor';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiNumber } from '@web/lib/date-time';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { FormField } from '@web/components/shared/form-validation';
import { NotFoundState, QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { getRestrictedZoneTypePresentation } from '@web/components/status/airspace-status-presentations';
import { AdminHelpDialog } from '@web/components/shared/admin-help-dialog';
import { RestrictedZoneHelpContent } from '@web/features/admin/components/restricted-zone-help-content';
import { restrictedZoneMapQueryKeys } from '@web/features/restricted-zones/api/restricted-zone-map-api';

type Action = 'archive' | 'publish' | 'version' | null;

function consumptionMessage(zone: AdminRestrictedZone): string {
  if (zone.status === 'DRAFT') {
    return 'Bản nháp này chưa xuất hiện trên bản đồ hoặc trong phân tích chuyến bay. Hãy xem trước và phát hành để áp dụng.';
  }
  if (zone.status === 'ARCHIVED') {
    return 'Phiên bản này đã được lưu trữ và không còn được dùng cho kế hoạch hoặc phân tích mới.';
  }
  const now = Date.now();
  const startsAt = new Date(zone.effectiveFrom).getTime();
  const endsAt = zone.effectiveTo === null ? null : new Date(zone.effectiveTo).getTime();
  if (startsAt > now) {
    return `Phiên bản đã phát hành và sẽ được dùng cho chuyến bay dự kiến từ ${formatDate(zone.effectiveFrom)}.`;
  }
  if (endsAt !== null && endsAt <= now) {
    return 'Phiên bản đã phát hành nhưng khoảng hiệu lực đã kết thúc. Phiên bản này không còn được dùng cho kế hoạch hoặc phân tích mới.';
  }
  return 'Phiên bản này đang được dùng trên bản đồ và trong phân tích cho các chuyến bay thuộc khoảng hiệu lực.';
}

export function AdminRestrictedZoneDetailPage({ zoneId }: Readonly<{ zoneId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action>(null);
  const [editing, setEditing] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [confirmEditClose, setConfirmEditClose] = useState(false);
  const [version, setVersion] = useState(1);
  const versionError =
    Number.isInteger(version) && version >= 1 && version <= 1_000_000
      ? undefined
      : 'Phiên bản mới phải là số nguyên từ 1 đến 1.000.000.';
  const validZoneId = /^[1-9]\d*$/.test(zoneId);
  const zone = useQuery({
    enabled: validZoneId,
    queryKey: adminKeys.zone(zoneId),
    queryFn: () => getAdminRestrictedZone(request, zoneId),
  });
  const refresh = async (value: AdminRestrictedZone) => {
    queryClient.setQueryData(adminKeys.zone(zoneId), value);
    await queryClient.invalidateQueries({ queryKey: adminKeys.zones() });
  };
  const update = useMutation({
    mutationFn: ({
      input,
      value,
    }: Readonly<{ input: RestrictedZoneInput; value: AdminRestrictedZone }>) =>
      updateAdminRestrictedZone(request, value, input),
    onSuccess: async (result) => {
      setEditDirty(false);
      setEditing(false);
      await refresh(result);
    },
  });
  const lifecycle = useMutation({
    mutationFn: ({
      selected,
      value,
    }: Readonly<{ selected: Exclude<Action, null>; value: AdminRestrictedZone }>) =>
      selected === 'version'
        ? createAdminRestrictedZoneVersion(request, value, version)
        : changeAdminRestrictedZone(request, value, selected),
    onSuccess: async (result, variables) => {
      setAction(null);
      if (variables.selected === 'version') {
        await queryClient.invalidateQueries({ queryKey: adminKeys.zones() });
        window.location.assign(`/admin/restricted-zones/${result.id}`);
      } else {
        await refresh(result);
        await queryClient.invalidateQueries({ queryKey: restrictedZoneMapQueryKeys.all });
        focusMainHeadingAfterDialogClose();
      }
    },
  });
  if (state.status !== 'authenticated') return null;
  if (!validZoneId) return <NotFoundState compact context="ADMIN" resourceName="khu vực hạn chế" />;
  if (zone.isLoading) return <DetailSkeleton label="Đang tải khu vực hạn chế" withMap />;
  if (zone.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={zone.error}
        onRetry={() => void zone.refetch()}
        resourceName="khu vực hạn chế"
      />
    );
  if (!zone.data) return null;
  const value = zone.data;
  const draft = value.status === 'DRAFT';
  const requestEditClose = () => {
    if (update.isPending) return;
    if (editDirty) {
      setConfirmEditClose(true);
      return;
    }
    setEditing(false);
  };
  return (
    <section>
      <Link className={buttonClass} href="/admin/restricted-zones">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Khu vực hạn chế
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {value.code} · phiên bản {value.version}
          </p>
          <h1 className="text-2xl font-semibold">{value.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge status={value.status} />
            <EffectiveWindowBadge
              effectiveFrom={value.effectiveFrom}
              effectiveUntil={value.effectiveTo}
            />
          </div>
          <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
            {consumptionMessage(value)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminHelpDialog
            description="Tìm hiểu cách chỉnh sửa hình học, kiểm tra bản nháp và quản lý vòng đời khu vực."
            title="Hướng dẫn quản lý khu vực hạn chế"
          >
            <RestrictedZoneHelpContent />
          </AdminHelpDialog>
          {draft ? (
            <button
              className={primaryButtonClass}
              onClick={() => {
                lifecycle.reset();
                setAction('publish');
              }}
              type="button"
            >
              <Send aria-hidden="true" className="size-4" />
              Phát hành
            </button>
          ) : null}
          {!draft ? (
            <button
              className={buttonClass}
              onClick={() => {
                setVersion(value.version + 1);
                lifecycle.reset();
                setAction('version');
              }}
              type="button"
            >
              <CopyPlus aria-hidden="true" className="size-4" />
              Tạo phiên bản
            </button>
          ) : null}
          {value.status !== 'ARCHIVED' ? (
            <button
              className={cautionButtonClass}
              onClick={() => {
                lifecycle.reset();
                setAction('archive');
              }}
              type="button"
            >
              <Archive aria-hidden="true" className="size-4" />
              Lưu trữ
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-6 grid gap-3 border-y py-4 text-sm md:grid-cols-3">
        <Info label="Mô tả" value={value.description ?? 'Không có mô tả'} />
        <Info
          label="Loại / mức độ"
          value={
            <span className="flex flex-wrap gap-2">
              <SemanticStatusBadge
                presentation={getRestrictedZoneTypePresentation(value.restrictionType)}
              />
              <SemanticStatusBadge presentation={getSeverityPresentation(value.severity)} />
            </span>
          }
        />
        <Info
          label="Khoảng hiệu lực"
          value={`${formatDate(value.effectiveFrom)} đến ${formatDate(value.effectiveTo)}`}
        />
        <Info
          label="Độ cao (mét)"
          value={`${value.altitudeFloorM ?? 'Không giới hạn'} đến ${value.altitudeCeilingM ?? 'Không giới hạn'}`}
        />
        <Info label="Nguồn" value={value.source} />
        <Info label="Tham chiếu nguồn" value={value.sourceReference ?? 'Chưa thiết lập'} />
        <Info label="Đã phát hành" value={formatDate(value.publishedAt)} />
        <Info label="Đã lưu trữ" value={formatDate(value.archivedAt)} />
      </div>
      <div className="mt-7">
        <h2 className="text-lg font-semibold">
          {draft ? 'Trình chỉnh sửa bản nháp' : 'Hình học và metadata'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {draft
            ? 'Xem trước hình học hiện tại trước khi lưu. Bản nháp không ảnh hưởng bản đồ hoặc phân tích.'
            : 'Phiên bản đã phát hành hoặc lưu trữ không thể chỉnh sửa trực tiếp. Hãy tạo phiên bản mới để thay đổi.'}
        </p>
        <div className="mt-5">
          {draft ? (
            <>
              {value.geometry ? (
                <RestrictedZoneMapEditor geometry={value.geometry} readOnly />
              ) : null}
              <button
                className={`${primaryButtonClass} mt-4`}
                onClick={() => {
                  update.reset();
                  setEditDirty(false);
                  setEditing(true);
                }}
                type="button"
              >
                <Pencil aria-hidden="true" className="size-4" /> Chỉnh sửa bản nháp
              </button>
            </>
          ) : value.geometry ? (
            <>
              <RestrictedZoneMapEditor geometry={value.geometry} readOnly />
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <Info
                  label="Đa giác / vòng / đỉnh"
                  value={`${value.geometrySummary.polygonCount} / ${value.geometrySummary.ringCount} / ${value.geometrySummary.vertexCount}`}
                />
                <Info
                  label="Diện tích ước tính"
                  value={`${formatUiNumber(value.geometrySummary.areaSquareMeters)} m²`}
                />
                <Info label="Hộp giới hạn" value={value.geometrySummary.bbox.join(', ')} />
                <Info label="Hash hình học" value={`${value.geometryHash.slice(0, 20)}...`} />
              </dl>
            </>
          ) : null}
        </div>
        {update.isError ? (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {getAdminErrorMessage(update.error)}
          </p>
        ) : null}
      </div>
      {action ? (
        <ConfirmationDialog
          actionDisabled={action === 'version' && versionError !== undefined}
          actionLabel={
            action === 'version'
              ? 'Tạo phiên bản nháp'
              : action === 'publish'
                ? 'Xuất bản khu vực'
                : 'Lưu trữ khu vực'
          }
          description={
            action === 'publish'
              ? 'Phiên bản này chỉ dùng cho phân tích mới trong khoảng hiệu lực. Báo cáo lịch sử không thay đổi.'
              : action === 'archive'
                ? 'Lưu trữ không phải xóa. Phân tích mới sẽ không chọn phiên bản này; các báo cáo cũ vẫn giữ dữ liệu gốc.'
                : 'Tạo một bản nháp mới từ khu vực hiện tại mà không làm thay đổi các báo cáo cũ.'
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
                ? 'Đang xuất bản...'
                : 'Đang lưu trữ...'
          }
          title={
            action === 'publish'
              ? `Xuất bản ${value.name} v${value.version}?`
              : action === 'archive'
                ? `Lưu trữ ${value.name} v${value.version}?`
                : 'Tạo phiên bản khu vực hạn chế'
          }
        >
          {action === 'version' ? (
            <FormField
              id="restricted-zone-new-version"
              label="Phiên bản mới"
              error={
                versionError ??
                (lifecycle.isError
                  ? (getAdminFieldError(lifecycle.error, 'restricted-zone-version')?.message ??
                    undefined)
                  : undefined)
              }
            >
              <input
                className={`${inputClass} mt-1`}
                max="1000000"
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
          getAdminFieldError(lifecycle.error, 'restricted-zone-version') === null ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(lifecycle.error)}
            </p>
          ) : null}
        </ConfirmationDialog>
      ) : null}
      {editing ? (
        <AdminDialog
          bodyClassName="overflow-hidden p-0"
          close={requestEditClose}
          description="Chỉnh sửa chỉ thay đổi bản nháp sau khi bạn kiểm tra và bấm lưu."
          pending={update.isPending}
          size="geometry-editor"
          title={`Chỉnh sửa ${value.name}`}
        >
          <AdminRestrictedZoneForm
            cancel={requestEditClose}
            model={value}
            onDirtyChange={setEditDirty}
            pending={update.isPending}
            preview={(input) => previewAdminRestrictedZone(request, input)}
            serverError={update.isError ? update.error : undefined}
            submit={(input) => update.mutate({ input, value })}
            workspace
          />
          {update.isError ? (
            <p
              className="absolute bottom-20 right-5 z-10 rounded-md border bg-background p-3 text-sm text-destructive"
              role="alert"
            >
              {getAdminErrorMessage(update.error)}
            </p>
          ) : null}
        </AdminDialog>
      ) : null}
      <ConfirmationDialog
        actionLabel="Bỏ thay đổi"
        description="Hình học hoặc thông tin bản nháp chưa lưu sẽ bị mất."
        intent="destructive"
        onConfirm={() => {
          setConfirmEditClose(false);
          setEditDirty(false);
          setEditing(false);
        }}
        onOpenChange={setConfirmEditClose}
        open={confirmEditClose}
        title="Bỏ thay đổi chưa lưu?"
      />
    </section>
  );
}

function Info({ label, value }: Readonly<{ label: string; value: ReactNode }>) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words">{value}</dd>
    </div>
  );
}
