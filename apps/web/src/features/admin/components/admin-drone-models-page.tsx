'use client';

import { Eye, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  createAdminDroneModel,
  getAdminErrorMessage,
  listAdminDroneModels,
  type DroneModelInput,
} from '@web/features/admin/api/admin-api';
import { AdminDroneModelForm } from '@web/features/admin/components/admin-drone-model-form';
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
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';

export function AdminDroneModelsPage() {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [manufacturerInput, setManufacturerInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const debouncedManufacturer = useDebouncedSearchValue(manufacturerInput);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(
    `${debouncedSearch}\u0000${debouncedManufacturer}`,
    page,
    setPage,
  );
  const [creating, setCreating] = useState(false);
  const query = new URLSearchParams({
    page: String(queryPage),
    pageSize: '25',
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(debouncedManufacturer ? { manufacturer: debouncedManufacturer } : {}),
    ...(status ? { status } : {}),
  }).toString();
  const models = useQuery({
    queryKey: adminKeys.modelList(query),
    queryFn: ({ signal }) => listAdminDroneModels(request, query, signal),
    placeholderData: (previousData) => previousData,
  });
  const create = useMutation({
    mutationFn: (input: DroneModelInput) => createAdminDroneModel(request, input),
    onSuccess: async () => {
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: adminKeys.models() });
    },
  });
  if (state.status !== 'authenticated') return null;
  const modelPage = models.data;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Quản trị danh mục</p>
          <h1 className="text-2xl font-semibold">Mẫu drone</h1>
        </div>
        <button
          className={primaryButtonClass}
          onClick={() => {
            create.reset();
            setCreating(true);
          }}
        >
          <Plus aria-hidden="true" className="size-4" />
          Tạo bản nháp
        </button>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-[minmax(14rem,1fr)_14rem_12rem]">
        <label className="relative">
          <span className="sr-only">Tìm mẫu drone</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Tìm theo mẫu"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Lọc theo nhà sản xuất</span>
          <input
            className={inputClass}
            onChange={(event) => {
              setManufacturerInput(event.target.value);
            }}
            placeholder="Nhà sản xuất"
            value={manufacturerInput}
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
            <option value="">Tất cả trạng thái</option>
            <option value="DRAFT">Bản nháp</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="ARCHIVED">Đã lưu trữ</option>
          </select>
        </label>
      </div>
      <div className="mt-5">
        {models.isLoading ? (
          <CollectionSkeleton label="Đang tải mẫu drone" />
        ) : models.isError ? (
          <ErrorState
            message={getAdminErrorMessage(models.error)}
            retry={() => void models.refetch()}
          />
        ) : modelPage === undefined ? (
          <CollectionSkeleton label="Đang tải mẫu drone" />
        ) : modelPage.items.length === 0 ? (
          <EmptyState>Không có mẫu drone phù hợp bộ lọc.</EmptyState>
        ) : (
          <>
            <ul className="divide-y border-y md:hidden" data-testid="admin-models-mobile-list">
              {modelPage.items.map((model) => (
                <li className="space-y-4 py-5" key={model.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{model.manufacturer}</p>
                      <p className="text-sm text-muted-foreground">
                        {model.modelName} · v{model.version}
                      </p>
                    </div>
                    <span className="flex flex-wrap justify-end gap-2">
                      <StatusBadge status={model.status} />
                      <EffectiveWindowBadge
                        effectiveFrom={model.effectiveAt}
                        effectiveUntil={null}
                      />
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Đang có hiệu lực</dt>
                      <dd>{formatDate(model.effectiveAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Đã lưu trữ</dt>
                      <dd>{formatDate(model.archivedAt)}</dd>
                    </div>
                  </dl>
                  <Link className={buttonClass} href={`/admin/drone-models/${model.id}`}>
                    <Eye aria-hidden="true" className="size-4" />
                    {model.status === 'DRAFT' ? 'Xem hoặc chỉnh sửa' : 'Xem'}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-models-table">
              <table className="w-full min-w-[58rem] border-collapse text-left text-sm">
                <thead className="border-y bg-muted/50">
                  <tr>
                    <th className="p-3">Mẫu</th>
                    <th className="p-3">Phiên bản</th>
                    <th className="p-3">Vòng đời</th>
                    <th className="p-3">Đã phát hành / có hiệu lực</th>
                    <th className="p-3">Đã lưu trữ</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {modelPage.items.map((model) => (
                    <tr className="border-b" key={model.id}>
                      <td className="p-3">
                        <p className="font-medium">{model.manufacturer}</p>
                        <p className="text-muted-foreground">{model.modelName}</p>
                      </td>
                      <td className="p-3">v{model.version}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <StatusBadge status={model.status} />
                          <EffectiveWindowBadge
                            effectiveFrom={model.effectiveAt}
                            effectiveUntil={null}
                          />
                        </div>
                      </td>
                      <td className="p-3">
                        <p>{formatDate(model.publishedAt)}</p>
                        <p className="text-xs text-muted-foreground">
                          Có hiệu lực: {formatDate(model.effectiveAt)}
                        </p>
                      </td>
                      <td className="p-3">{formatDate(model.archivedAt)}</td>
                      <td className="p-3 text-right">
                        <Link className={buttonClass} href={`/admin/drone-models/${model.id}`}>
                          <Eye aria-hidden="true" className="size-4" />
                          {model.status === 'DRAFT' ? 'Xem hoặc chỉnh sửa' : 'Xem'}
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
      {modelPage ? (
        <Pagination
          page={queryPage}
          pageSize={modelPage.pageSize}
          setPage={setPage}
          total={modelPage.total}
        />
      ) : null}
      {creating ? (
        <AdminDialog
          close={() => {
            if (!create.isPending) setCreating(false);
          }}
          description="Phiên bản nháp không được công khai cho đến khi phát hành."
          pending={create.isPending}
          title="Tạo bản nháp mẫu drone"
        >
          <AdminDroneModelForm
            pending={create.isPending}
            submit={(input) => create.mutate(input)}
          />
          {create.isError ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(create.error)}
            </p>
          ) : null}
        </AdminDialog>
      ) : null}
    </section>
  );
}
