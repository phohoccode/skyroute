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
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';

type Action = 'archive' | 'publish' | 'version' | null;

export function AdminRestrictedZoneDetailPage({ zoneId }: Readonly<{ zoneId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action>(null);
  const [version, setVersion] = useState(1);
  const zone = useQuery({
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
  if (zone.isLoading) return <DetailSkeleton label="Loading restricted zone" withMap />;
  if (zone.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={zone.error}
        onRetry={() => void zone.refetch()}
        resourceName="restricted zone"
      />
    );
  if (!zone.data) return null;
  const value = zone.data;
  const draft = value.status === 'DRAFT';
  return (
    <section>
      <Link className={buttonClass} href="/admin/restricted-zones">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Restricted zones
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {value.code} · version {value.version}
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
              Publish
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
              Create version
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
              Archive
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-6 grid gap-3 border-y py-4 text-sm md:grid-cols-3">
        <Info label="Type / severity" value={`${value.restrictionType} / ${value.severity}`} />
        <Info
          label="Effective window"
          value={`${formatDate(value.effectiveFrom)} to ${formatDate(value.effectiveTo)}`}
        />
        <Info
          label="Altitude (meters)"
          value={`${value.altitudeFloorM ?? 'Unbounded'} to ${value.altitudeCeilingM ?? 'Unbounded'}`}
        />
        <Info label="Source" value={value.source} />
        <Info label="Published" value={formatDate(value.publishedAt)} />
        <Info label="Archived" value={formatDate(value.archivedAt)} />
      </div>
      <div className="mt-7">
        <h2 className="text-lg font-semibold">
          {draft ? 'Draft editor' : 'Geometry and metadata'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {draft
            ? 'Preview the current geometry before saving. Drafts do not affect analysis.'
            : 'Active and archived versions are immutable. Create a version to make changes.'}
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
                  label="Polygons / rings / vertices"
                  value={`${value.geometrySummary.polygonCount} / ${value.geometrySummary.ringCount} / ${value.geometrySummary.vertexCount}`}
                />
                <Info
                  label="Area estimate"
                  value={`${value.geometrySummary.areaSquareMeters.toLocaleString()} m²`}
                />
                <Info label="Bbox" value={value.geometrySummary.bbox.join(', ')} />
                <Info label="Geometry hash" value={`${value.geometryHash.slice(0, 20)}...`} />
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
              ? `Publish ${value.name} v${value.version}?`
              : action === 'archive'
                ? `Archive ${value.name} v${value.version}?`
                : 'Create restricted zone version'
          }
        >
          {action === 'publish' ? (
            <p className="text-sm text-muted-foreground">
              This version becomes available to new analyses only within its effective window.
              Historical reports remain unchanged.
            </p>
          ) : action === 'archive' ? (
            <p className="text-sm text-muted-foreground">
              Archiving is not deletion. New analyses stop selecting this version; historical
              reports keep their original evidence.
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
              type="button"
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
              type="button"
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

function Info({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words">{value}</dd>
    </div>
  );
}
