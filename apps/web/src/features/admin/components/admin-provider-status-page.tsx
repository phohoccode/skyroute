'use client';

import {
  AlertTriangle,
  CheckCircle2,
  CircleHelp,
  LoaderCircle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  getAdminErrorMessage,
  getProviderStatus,
  type ProviderComponentStatus,
} from '@web/features/admin/api/admin-api';
import { buttonClass, ErrorState, formatDate } from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { cn } from '@web/lib/utils';

const icons = {
  UP: CheckCircle2,
  DEGRADED: AlertTriangle,
  DOWN: XCircle,
  UNKNOWN: CircleHelp,
} as const;

function Status({ status }: Readonly<{ status: ProviderComponentStatus }>) {
  const Icon = icons[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-semibold',
        status === 'UP' && 'text-emerald-700',
        status === 'DEGRADED' && 'text-amber-700',
        status === 'DOWN' && 'text-destructive',
        status === 'UNKNOWN' && 'text-muted-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {status}
    </span>
  );
}

export function AdminProviderStatusPage() {
  const { request, state } = useAuth();
  const client = useQueryClient();
  const status = useQuery({
    queryFn: () => getProviderStatus(request),
    queryKey: adminKeys.providerStatus(),
  });
  const refresh = useMutation({
    mutationFn: () => getProviderStatus(request, true),
    onSuccess: (data) => client.setQueryData(adminKeys.providerStatus(), data),
  });
  if (state.status !== 'authenticated') return null;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Operational overview</p>
          <h1 className="text-2xl font-semibold">Administration</h1>
        </div>
        <button
          className={buttonClass}
          disabled={refresh.isPending}
          onClick={() => refresh.mutate()}
          type="button"
        >
          <RefreshCw
            aria-hidden="true"
            className={cn('size-4', refresh.isPending && 'animate-spin')}
          />
          {refresh.isPending ? 'Refreshing...' : 'Refresh status'}
        </button>
      </div>
      {status.isPending ? (
        <div className="grid min-h-48 place-items-center" role="status">
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
          <span className="sr-only">Loading provider status</span>
        </div>
      ) : null}
      {status.isError ? (
        <ErrorState
          message={getAdminErrorMessage(status.error)}
          retry={() => void status.refetch()}
        />
      ) : null}
      {status.data ? (
        <>
          <div className="mt-5 flex items-center gap-3 border-y py-4">
            <span className="text-sm font-medium">Overall status</span>
            <Status status={status.data.overallStatus} />
            <span className="text-xs text-muted-foreground">
              Checked {formatDate(status.data.generatedAt)}
            </span>
          </div>
          <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3">
            {status.data.components.map((component) => (
              <article className="bg-background p-4" key={component.key}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold">{component.label}</h2>
                  <Status status={component.status} />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{component.message}</p>
                <dl className="mt-3 space-y-1 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt>Latency</dt>
                    <dd>
                      {component.latencyMs === null ? 'Not available' : `${component.latencyMs} ms`}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Last success</dt>
                    <dd>{formatDate(component.lastSuccessfulCheck)}</dd>
                  </div>
                  {component.providerFreshness ? (
                    <div className="flex justify-between gap-3">
                      <dt>Freshness</dt>
                      <dd>{component.providerFreshness}</dd>
                    </div>
                  ) : null}
                </dl>
                {component.queueCounts ? (
                  <p className="mt-3 text-xs">
                    Waiting {component.queueCounts.waiting} · Active {component.queueCounts.active}{' '}
                    · Delayed {component.queueCounts.delayed} · Failed{' '}
                    {component.queueCounts.failed}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Status checks are cached briefly and do not replace production monitoring. Policy{' '}
            {status.data.policyVersion}.
          </p>
        </>
      ) : null}
      {refresh.isError ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {getAdminErrorMessage(refresh.error)}
        </p>
      ) : null}
    </section>
  );
}
