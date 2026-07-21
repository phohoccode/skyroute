'use client';

import { Eye, LoaderCircle, Plus, Search } from 'lucide-react';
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
  ErrorState,
  formatDate,
  inputClass,
  Pagination,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';

export function AdminDroneModelsPage() {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const query = new URLSearchParams({
    page: String(page),
    pageSize: '25',
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(manufacturer.trim() ? { manufacturer: manufacturer.trim() } : {}),
    ...(status ? { status } : {}),
  }).toString();
  const models = useQuery({
    queryKey: adminKeys.modelList(query),
    queryFn: () => listAdminDroneModels(request, query),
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
          <p className="text-sm font-medium text-muted-foreground">Catalog governance</p>
          <h1 className="text-2xl font-semibold">Drone models</h1>
        </div>
        <button
          className={primaryButtonClass}
          onClick={() => {
            create.reset();
            setCreating(true);
          }}
        >
          <Plus aria-hidden="true" className="size-4" />
          Create draft
        </button>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-[minmax(14rem,1fr)_14rem_12rem]">
        <label className="relative">
          <span className="sr-only">Search drone models</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search model"
            value={search}
          />
        </label>
        <label>
          <span className="sr-only">Filter by manufacturer</span>
          <input
            className={inputClass}
            onChange={(event) => {
              setManufacturer(event.target.value);
              setPage(1);
            }}
            placeholder="Manufacturer"
            value={manufacturer}
          />
        </label>
        <label>
          <span className="sr-only">Filter by lifecycle status</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="DRAFT">DRAFT</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </label>
      </div>
      <div className="mt-5 overflow-x-auto">
        {models.isLoading ? (
          <p className="py-10 text-center text-sm" role="status">
            <LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />
            Loading drone models...
          </p>
        ) : models.isError ? (
          <ErrorState
            message={getAdminErrorMessage(models.error)}
            retry={() => void models.refetch()}
          />
        ) : modelPage === undefined ? (
          <p className="py-10 text-center text-sm" role="status">
            Loading drone models...
          </p>
        ) : modelPage.items.length === 0 ? (
          <EmptyState>No drone models match these filters.</EmptyState>
        ) : (
          <table className="w-full min-w-[58rem] border-collapse text-left text-sm">
            <thead className="border-y bg-muted/50">
              <tr>
                <th className="p-3">Model</th>
                <th className="p-3">Version</th>
                <th className="p-3">Lifecycle</th>
                <th className="p-3">Published / effective</th>
                <th className="p-3">Archived</th>
                <th className="p-3 text-right">Actions</th>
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
                    <StatusBadge status={model.status} />
                  </td>
                  <td className="p-3">
                    <p>{formatDate(model.publishedAt)}</p>
                    <p className="text-xs text-muted-foreground">
                      Effective: {formatDate(model.effectiveAt)}
                    </p>
                  </td>
                  <td className="p-3">{formatDate(model.archivedAt)}</td>
                  <td className="p-3 text-right">
                    <Link className={buttonClass} href={`/admin/drone-models/${model.id}`}>
                      <Eye aria-hidden="true" className="size-4" />
                      {model.status === 'DRAFT' ? 'View or edit' : 'View'}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {modelPage ? (
        <Pagination
          page={page}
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
          title="Create drone model draft"
        >
          <p className="mb-4 text-sm text-muted-foreground">
            Draft versions are private until explicitly published.
          </p>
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
