'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  changeAdminRestrictedZone,
  createAdminRestrictedZoneVersion,
  getAdminErrorMessage,
  getAdminRestrictedZone,
  previewAdminRestrictedZone,
  updateAdminRestrictedZone,
  type AdminRestrictedZone,
  type RestrictedZoneInput,
} from '@web/features/admin/api/admin-api';
import { AdminRestrictedZoneForm } from '@web/features/admin/components/admin-restricted-zone-form';
import {
  AdminDialog,
  buttonClass,
  destructiveButtonClass,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { RestrictedZoneMapEditor } from '@web/features/admin/components/restricted-zone-map-editor';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiNumber } from '@web/lib/date-time';
import { getStatusLabel } from '@web/content/vi/common';
import { NotFoundState, QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';

type Action = 'archive' | 'publish' | 'version' | null;

export function AdminRestrictedZoneDetailPage({ zoneId }: Readonly<{ zoneId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action>(null);
  const [version, setVersion] = useState(1);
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
    onSuccess: refresh,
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
      } else await refresh(result);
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
          <div className="mt-2">
            <StatusBadge status={value.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <button
              className={primaryButtonClass}
              onClick={() => {
                lifecycle.reset();
                setAction('publish');
              }}
              type="button"
            >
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
              Tạo phiên bản
            </button>
          ) : null}
          {value.status !== 'ARCHIVED' ? (
            <button
              className={destructiveButtonClass}
              onClick={() => {
                lifecycle.reset();
                setAction('archive');
              }}
              type="button"
            >
              Lưu trữ
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-6 grid gap-3 border-y py-4 text-sm md:grid-cols-3">
        <Info label="Mô tả" value={value.description ?? 'Không có mô tả'} />
        <Info
          label="Loại / mức độ"
          value={`${getStatusLabel(value.restrictionType)} / ${getStatusLabel(value.severity)}`}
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
            ? 'Xem trước hình học hiện tại trước khi lưu. Bản nháp không ảnh hưởng phân tích.'
            : 'Phiên bản đang hoạt động và đã lưu trữ là bất biến. Hãy tạo phiên bản để thay đổi.'}
        </p>
        <div className="mt-5">
          {draft ? (
            <AdminRestrictedZoneForm
              model={value}
              pending={update.isPending}
              preview={(input) => previewAdminRestrictedZone(request, input)}
              submit={(input) => update.mutate({ input, value })}
            />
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
        <AdminDialog
          close={() => {
            if (!lifecycle.isPending) setAction(null);
          }}
          title={
            action === 'publish'
              ? `Xuất bản ${value.name} v${value.version}?`
              : action === 'archive'
                ? `Lưu trữ ${value.name} v${value.version}?`
                : 'Tạo phiên bản khu vực hạn chế'
          }
        >
          {action === 'publish' ? (
            <p className="text-sm text-muted-foreground">
              Phiên bản này chỉ dùng cho phân tích mới trong khoảng hiệu lực. Báo cáo lịch sử không
              thay đổi.
            </p>
          ) : action === 'archive' ? (
            <p className="text-sm text-muted-foreground">
              Lưu trữ không phải xóa. Phân tích mới sẽ không chọn phiên bản này; báo cáo lịch sử vẫn
              giữ bằng chứng gốc.
            </p>
          ) : (
            <label className="text-sm font-medium">
              Phiên bản mới
              <input
                className={`${inputClass} mt-1`}
                min="1"
                onChange={(event) => setVersion(Number(event.target.value))}
                type="number"
                value={version}
              />
            </label>
          )}
          {lifecycle.isError ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(lifecycle.error)}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <button
              className={buttonClass}
              disabled={lifecycle.isPending}
              onClick={() => setAction(null)}
              type="button"
            >
              Hủy
            </button>
            <button
              className={action === 'archive' ? destructiveButtonClass : primaryButtonClass}
              disabled={
                lifecycle.isPending ||
                (action === 'version' && (!Number.isInteger(version) || version < 1))
              }
              onClick={() => lifecycle.mutate({ selected: action, value })}
              type="button"
            >
              {lifecycle.isPending
                ? 'Đang lưu...'
                : action === 'version'
                  ? 'Tạo phiên bản nháp'
                  : action === 'publish'
                    ? 'Xác nhận xuất bản'
                    : 'Xác nhận lưu trữ'}
            </button>
          </div>
        </AdminDialog>
      ) : null}
    </section>
  );
}

function Info({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words">{value}</dd>
    </div>
  );
}
