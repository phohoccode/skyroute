'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  changeAdminDroneModel,
  createAdminDroneModelVersion,
  getAdminDroneModel,
  getAdminErrorMessage,
  updateAdminDroneModel,
  type AdminDroneModel,
  type DroneModelInput,
} from '@web/features/admin/api/admin-api';
import { AdminDroneModelForm } from '@web/features/admin/components/admin-drone-model-form';
import {
  AdminDialog,
  buttonClass,
  destructiveButtonClass,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';

type LifecycleAction = 'archive' | 'publish' | 'version';

export function AdminDroneModelDetailPage({ modelId }: Readonly<{ modelId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<LifecycleAction | null>(null);
  const [version, setVersion] = useState(1);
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
        await queryClient.invalidateQueries({ queryKey: ['drone-models'] });
    },
  });
  if (state.status !== 'authenticated') return null;
  if (model.isLoading) return <DetailSkeleton label="Loading drone model" />;
  if (model.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={model.error}
        onRetry={() => void model.refetch()}
        resourceName="drone model"
      />
    );
  const value = model.data;
  if (value === undefined) return <DetailSkeleton label="Loading drone model" />;
  const draft = value.status === 'DRAFT';
  return (
    <section>
      <Link className={buttonClass} href="/admin/drone-models">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Drone models
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Catalog version #{value.id}</p>
          <h1 className="text-2xl font-semibold">
            {value.manufacturer} {value.modelName} v{value.version}
          </h1>
        </div>
        <StatusBadge status={value.status} />
      </div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-y py-6 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Published</dt>
          <dd className="mt-1 text-sm">{formatDate(value.publishedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Effective</dt>
          <dd className="mt-1 text-sm">{formatDate(value.effectiveAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Archived</dt>
          <dd className="mt-1 text-sm">{formatDate(value.archivedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Updated</dt>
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
            Publish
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
            Create new version
          </button>
        )}
        {value.status !== 'ARCHIVED' ? (
          <button
            className={destructiveButtonClass}
            onClick={() => {
              lifecycle.reset();
              setAction('archive');
            }}
          >
            Archive
          </button>
        ) : null}
      </div>
      <div className="mt-8">
        <h2 className="text-lg font-semibold">Specifications</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {draft
            ? 'Draft specifications can be edited until publication.'
            : 'Published and archived versions are read-only. Create a new version to change specifications.'}
        </p>
        <div className="mt-5 max-w-3xl">
          {draft ? (
            <AdminDroneModelForm
              model={value}
              pending={update.isPending}
              submit={(input) => update.mutate({ input, value })}
            />
          ) : (
            <dl className="grid gap-4 border-y py-5 sm:grid-cols-2">
              <Spec label="Weight" unit="kg" value={value.weightKg} />
              <Spec label="Cruise speed" unit="m/s" value={value.cruiseSpeedMps} />
              <Spec label="Maximum speed" unit="m/s" value={value.maxSpeedMps} />
              <Spec label="Maximum wind speed" unit="m/s" value={value.maxWindSpeedMps} />
              <Spec label="Nominal flight time" unit="minutes" value={value.nominalFlightMinutes} />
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
        <AdminDialog
          close={() => {
            if (!lifecycle.isPending) setAction(null);
          }}
          title={
            action === 'publish'
              ? `Publish ${value.manufacturer} ${value.modelName} v${value.version}?`
              : action === 'archive'
                ? `Archive ${value.manufacturer} ${value.modelName} v${value.version}?`
                : 'Create a new version'
          }
        >
          {action === 'publish' ? (
            <p className="text-sm text-muted-foreground">
              The version becomes available for new drone selections. Historical references remain
              unchanged.
            </p>
          ) : action === 'archive' ? (
            <p className="text-sm text-muted-foreground">
              The version will no longer be offered for new selections. Existing drones and flight
              plans retain their reference.
            </p>
          ) : (
            <label className="text-sm font-medium">
              New version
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
            >
              Cancel
            </button>
            <button
              className={action === 'archive' ? destructiveButtonClass : primaryButtonClass}
              disabled={
                lifecycle.isPending ||
                (action === 'version' && (!Number.isInteger(version) || version < 1))
              }
              onClick={() => lifecycle.mutate({ selected: action, value })}
            >
              {lifecycle.isPending
                ? 'Saving...'
                : action === 'version'
                  ? 'Create draft version'
                  : `Confirm ${action}`}
            </button>
          </div>
        </AdminDialog>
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
