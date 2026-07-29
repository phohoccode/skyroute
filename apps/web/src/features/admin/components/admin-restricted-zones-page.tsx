'use client';

import { Eye, FileUp, LoaderCircle, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  commitRestrictedZoneImport,
  createAdminRestrictedZone,
  getAdminErrorMessage,
  listAdminRestrictedZones,
  previewAdminRestrictedZone,
  previewRestrictedZoneImport,
  type RestrictedZoneImportPreview,
  type RestrictedZoneInput,
} from '@web/features/admin/api/admin-api';
import { AdminRestrictedZoneForm } from '@web/features/admin/components/admin-restricted-zone-form';
import {
  AdminDialog,
  buttonClass,
  EmptyState,
  EffectiveWindowBadge,
  ErrorState,
  formatDate,
  inputClass,
  Pagination,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { FileUploadButton } from '@web/components/shared/file-upload-button';
import { formatFileSize, SelectedFileSummary } from '@web/components/shared/selected-file-summary';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';
import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { getRestrictedZoneTypePresentation } from '@web/components/status/airspace-status-presentations';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';

const restrictedZoneImportMaxBytes = 2 * 1_024 * 1_024;

export function AdminRestrictedZonesPage() {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [status, setStatus] = useState('');
  const [restrictionType, setRestrictionType] = useState('');
  const [sourceInput, setSourceInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const debouncedSource = useDebouncedSearchValue(sourceInput);
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(
    `${debouncedSearch}\u0000${debouncedSource}`,
    page,
    setPage,
  );
  const [creating, setCreating] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const [confirmCreateClose, setConfirmCreateClose] = useState(false);
  const [importing, setImporting] = useState(false);
  const query = new URLSearchParams({
    page: String(queryPage),
    pageSize: '25',
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(status ? { status } : {}),
    ...(restrictionType ? { restrictionType } : {}),
    ...(debouncedSource ? { source: debouncedSource } : {}),
  }).toString();
  const zones = useQuery({
    queryKey: adminKeys.zoneList(query),
    queryFn: ({ signal }) => listAdminRestrictedZones(request, query, signal),
    placeholderData: (previousData) => previousData,
  });
  const create = useMutation({
    mutationFn: (input: RestrictedZoneInput) => createAdminRestrictedZone(request, input),
    onSuccess: async () => {
      setCreateDirty(false);
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: adminKeys.zones() });
    },
  });
  if (state.status !== 'authenticated') return null;
  const requestCreateClose = () => {
    if (create.isPending) return;
    if (createDirty) {
      setConfirmCreateClose(true);
      return;
    }
    setCreating(false);
  };
  const zonePage = zones.data;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Quản trị không phận</p>
          <h1 className="text-2xl font-semibold">Khu vực hạn chế</h1>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <button
            className={`${buttonClass} w-full sm:w-auto`}
            onClick={() => setImporting(true)}
            type="button"
          >
            <FileUp aria-hidden="true" className="size-4" />
            Nhập GeoJSON
          </button>
          <button
            className={`${primaryButtonClass} w-full sm:w-auto`}
            onClick={() => {
              create.reset();
              setCreateDirty(false);
              setCreating(true);
            }}
            type="button"
          >
            <Plus aria-hidden="true" className="size-4" />
            Tạo khu vực
          </button>
        </div>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(14rem,1fr)_12rem_12rem_14rem]">
        <label className="relative">
          <span className="sr-only">Tìm khu vực hạn chế</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Tìm theo tên hoặc mã"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Lọc theo vòng đời</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            value={status}
          >
            <option value="">Tất cả vòng đời</option>
            <option value="DRAFT">Bản nháp</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="ARCHIVED">Đã lưu trữ</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Lọc theo loại hạn chế</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setRestrictionType(event.target.value);
              setPage(1);
            }}
            value={restrictionType}
          >
            <option value="">Tất cả loại</option>
            <option value="PROHIBITED">Cấm bay</option>
            <option value="WARNING">Cảnh báo</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Lọc theo nguồn</span>
          <input
            className={inputClass}
            onChange={(event) => {
              setSourceInput(event.target.value);
            }}
            placeholder="Nguồn"
            value={sourceInput}
          />
        </label>
      </div>
      <div className="mt-5">
        {zones.isLoading ? (
          <CollectionSkeleton label="Đang tải khu vực hạn chế" />
        ) : zones.isError ? (
          <ErrorState
            message={getAdminErrorMessage(zones.error)}
            retry={() => void zones.refetch()}
          />
        ) : zonePage === undefined ? (
          <CollectionSkeleton label="Đang tải khu vực hạn chế" />
        ) : zonePage.items.length === 0 ? (
          <EmptyState>Không có khu vực hạn chế phù hợp bộ lọc.</EmptyState>
        ) : (
          <>
            <ul className="divide-y border-y md:hidden" data-testid="admin-zones-mobile-list">
              {zonePage.items.map((zone) => (
                <li className="space-y-4 py-5" key={zone.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{zone.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {zone.code} · v{zone.version}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <SemanticStatusBadge
                          presentation={getRestrictedZoneTypePresentation(zone.restrictionType)}
                        />
                        <SemanticStatusBadge
                          presentation={getSeverityPresentation(zone.severity)}
                        />
                      </div>
                    </div>
                    <span className="flex flex-wrap justify-end gap-2">
                      <StatusBadge status={zone.status} />
                      <EffectiveWindowBadge
                        effectiveFrom={zone.effectiveFrom}
                        effectiveUntil={zone.effectiveTo}
                      />
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Đang có hiệu lực</dt>
                      <dd>{formatDate(zone.effectiveFrom)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Hình học</dt>
                      <dd>
                        {zone.geometrySummary.polygonCount} đa giác,{' '}
                        {zone.geometrySummary.vertexCount} đỉnh
                      </dd>
                    </div>
                  </dl>
                  <Link className={buttonClass} href={`/admin/restricted-zones/${zone.id}`}>
                    <Eye aria-hidden="true" className="size-4" />
                    {zone.status === 'DRAFT' ? 'Xem hoặc chỉnh sửa' : 'Xem'}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-zones-table">
              <table className="w-full min-w-[76rem] border-collapse text-left text-sm">
                <thead className="border-y bg-muted/50">
                  <tr>
                    <th className="p-3">Khu vực</th>
                    <th className="p-3">Phiên bản</th>
                    <th className="p-3">Loại / mức độ</th>
                    <th className="p-3">Vòng đời</th>
                    <th className="p-3">Khoảng hiệu lực</th>
                    <th className="p-3">Độ cao (m)</th>
                    <th className="p-3">Hình học</th>
                    <th className="p-3">Đã cập nhật</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {zonePage.items.map((zone) => (
                    <tr className="border-b" key={zone.id}>
                      <td className="p-3">
                        <p className="font-medium">{zone.name}</p>
                        <p className="text-muted-foreground">{zone.code}</p>
                      </td>
                      <td className="p-3">v{zone.version}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <SemanticStatusBadge
                            presentation={getRestrictedZoneTypePresentation(zone.restrictionType)}
                          />
                          <SemanticStatusBadge
                            presentation={getSeverityPresentation(zone.severity)}
                          />
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <StatusBadge status={zone.status} />
                          <EffectiveWindowBadge
                            effectiveFrom={zone.effectiveFrom}
                            effectiveUntil={zone.effectiveTo}
                          />
                        </div>
                      </td>
                      <td className="p-3">
                        <p>{formatDate(zone.effectiveFrom)}</p>
                        <p className="text-xs text-muted-foreground">
                          đến {formatDate(zone.effectiveTo)}
                        </p>
                      </td>
                      <td className="p-3">
                        {zone.altitudeFloorM ?? 'Không giới hạn'} -{' '}
                        {zone.altitudeCeilingM ?? 'Không giới hạn'}
                      </td>
                      <td className="p-3">
                        {zone.geometrySummary.polygonCount} đa giác,{' '}
                        {zone.geometrySummary.vertexCount} đỉnh
                      </td>
                      <td className="p-3">{formatDate(zone.updatedAt)}</td>
                      <td className="p-3 text-right">
                        <Link className={buttonClass} href={`/admin/restricted-zones/${zone.id}`}>
                          <Eye aria-hidden="true" className="size-4" />
                          {zone.status === 'DRAFT' ? 'Xem hoặc chỉnh sửa' : 'Xem'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {zonePage ? (
        <Pagination
          page={queryPage}
          pageSize={zonePage.pageSize}
          setPage={setPage}
          total={zonePage.total}
        />
      ) : null}
      {creating ? (
        <AdminDialog
          bodyClassName="overflow-hidden p-0"
          close={requestCreateClose}
          description="Bản nháp không ảnh hưởng phân tích chuyến bay cho đến khi được phát hành."
          pending={create.isPending}
          size="geometry-editor"
          title="Tạo bản nháp khu vực hạn chế"
        >
          <AdminRestrictedZoneForm
            cancel={requestCreateClose}
            onDirtyChange={setCreateDirty}
            pending={create.isPending}
            preview={(input) => previewAdminRestrictedZone(request, input)}
            submit={(input) => create.mutate(input)}
            workspace
          />
          {create.isError ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(create.error)}
            </p>
          ) : null}
        </AdminDialog>
      ) : null}
      <ConfirmationDialog
        actionLabel="Bỏ thay đổi"
        description="Hình học hoặc thông tin khu vực chưa được lưu sẽ bị mất."
        intent="destructive"
        onConfirm={() => {
          setConfirmCreateClose(false);
          setCreateDirty(false);
          setCreating(false);
        }}
        onOpenChange={setConfirmCreateClose}
        open={confirmCreateClose}
        title="Bỏ thay đổi chưa lưu?"
      />
      {importing ? <RestrictedZoneImportDialog close={() => setImporting(false)} /> : null}
    </section>
  );
}

function RestrictedZoneImportDialog({ close }: Readonly<{ close(): void }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [geoJson, setGeoJson] = useState<unknown>();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const preview = useMutation({
    mutationFn: (value: unknown) => previewRestrictedZoneImport(request, value),
  });
  const commit = useMutation({
    mutationFn: ({
      value,
      result,
    }: Readonly<{ value: unknown; result: RestrictedZoneImportPreview }>) =>
      commitRestrictedZoneImport(request, value, result.previewHash),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: adminKeys.zones() });
      close();
    },
  });
  const select = async (file: File) => {
    setClientError(null);
    const extension = file.name.toLowerCase();
    if (
      (!extension.endsWith('.geojson') && !extension.endsWith('.json')) ||
      file.size === 0 ||
      file.size > restrictedZoneImportMaxBytes ||
      !['application/geo+json', 'application/json', 'text/plain', ''].includes(file.type)
    ) {
      setClientError(
        `Chọn tệp văn bản .geojson hoặc .json không rỗng và không lớn hơn ${formatFileSize(restrictedZoneImportMaxBytes)}.`,
      );
      return;
    }
    try {
      const value = JSON.parse(await file.text()) as unknown;
      preview.reset();
      commit.reset();
      setSelectedFile(file);
      setGeoJson(value);
      preview.mutate(value);
    } catch {
      setClientError('Tệp đã chọn không phải JSON hợp lệ.');
    }
  };
  return (
    <AdminDialog
      close={() => {
        if (!commit.isPending) close();
      }}
      description="Nhập tệp chỉ tạo bản nháp. Việc chọn tệp chạy xác thực xem trước và không tự động ghi dữ liệu."
      pending={commit.isPending}
      size="lg"
      title="Nhập GeoJSON"
    >
      <div className="mt-4">
        {selectedFile === null ? (
          <FileUploadButton
            accept=".geojson,.json,application/geo+json,application/json,text/plain"
            action="import"
            description={`Chấp nhận GeoJSON dạng Polygon hoặc MultiPolygon, tối đa ${formatFileSize(restrictedZoneImportMaxBytes)}.`}
            error={clientError}
            label="Chọn tệp GeoJSON"
            onFileSelect={(file) => void select(file)}
          />
        ) : (
          <SelectedFileSummary
            file={selectedFile}
            onRemove={
              commit.isPending
                ? undefined
                : () => {
                    setSelectedFile(null);
                    setGeoJson(undefined);
                    setClientError(null);
                    preview.reset();
                    commit.reset();
                  }
            }
            replaceControl={
              <FileUploadButton
                accept=".geojson,.json,application/geo+json,application/json,text/plain"
                action="replace"
                disabled={commit.isPending}
                error={clientError}
                label="Thay tệp"
                onFileSelect={(file) => void select(file)}
                pending={preview.isPending}
                pendingLabel="Đang xác thực tệp..."
                variant="ghost"
              />
            }
            statusLabel={
              preview.isPending
                ? 'Đang xác thực cấu trúc và nội dung GeoJSON.'
                : preview.data?.importable === true
                  ? 'Tệp đã vượt qua bước xem trước và sẵn sàng để xác nhận nhập.'
                  : 'Tệp đã chọn cần được xem xét theo kết quả xác thực bên dưới.'
            }
          />
        )}
      </div>
      {preview.isPending ? (
        <p className="mt-4 text-sm" role="status">
          Đang xác thực dữ liệu nhập...
        </p>
      ) : null}
      {preview.isError ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {getAdminErrorMessage(preview.error)}
        </p>
      ) : null}
      {preview.data ? (
        <div className="mt-4">
          <p className="font-medium">
            {preview.data.featureCount} đối tượng:{' '}
            {preview.data.importable
              ? 'sẵn sàng nhập dưới dạng bản nháp'
              : 'đã phát hiện lỗi chặn thao tác'}
          </p>
          <div className="mt-3 max-h-56 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Đối tượng</th>
                  <th className="p-2">Tên / mã</th>
                  <th className="p-2">Xác thực</th>
                </tr>
              </thead>
              <tbody>
                {preview.data.results.map((result) => (
                  <tr className="border-t" key={result.index}>
                    <td className="p-2">#{result.index + 1}</td>
                    <td className="p-2">
                      {result.proposed.name}
                      <br />
                      <span className="text-muted-foreground">{result.proposed.code}</span>
                    </td>
                    <td className="p-2">{result.importable ? 'Bản nháp hợp lệ' : 'Bị chặn'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className={`${primaryButtonClass} mt-4 w-full`}
            disabled={!preview.data.importable || commit.isPending || geoJson === undefined}
            onClick={() => {
              if (geoJson !== undefined) commit.mutate({ value: geoJson, result: preview.data });
            }}
            type="button"
          >
            {commit.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <FileUp aria-hidden="true" className="size-4" />
            )}
            {commit.isPending ? 'Đang nhập dữ liệu...' : 'Xác nhận nhập dưới dạng bản nháp'}
          </button>
        </div>
      ) : null}
      {commit.isError ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {getAdminErrorMessage(commit.error)}
        </p>
      ) : null}
    </AdminDialog>
  );
}
