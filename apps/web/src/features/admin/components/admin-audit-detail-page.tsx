'use client';

import { ArrowLeft, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';

import { adminKeys, getAuditLog } from '@web/features/admin/api/admin-api';
import { buttonClass, formatDate } from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';

const entityRoutes: Readonly<Record<string, string>> = {
  DRONE_MODEL: '/admin/drone-models',
  RESTRICTED_ZONE: '/admin/restricted-zones',
  SAFETY_RULE: '/admin/safety-rules',
  SAFETY_RULE_SET: '/admin/safety-rules',
  USER: '/admin/users',
};

function displayValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  const serialized = JSON.stringify(value);
  return serialized.length > 500 ? `${serialized.slice(0, 500)}…` : serialized;
}

export function AdminAuditDetailPage({ auditId }: Readonly<{ auditId: string }>) {
  const { request, state } = useAuth();
  const audit = useQuery({
    queryFn: () => getAuditLog(request, auditId),
    queryKey: adminKeys.audit(auditId),
  });
  if (state.status !== 'authenticated') return null;
  if (audit.isPending)
    return (
      <div className="grid min-h-48 place-items-center" role="status">
        <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
        <span className="sr-only">Loading audit event</span>
      </div>
    );
  if (audit.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={audit.error}
        onRetry={() => void audit.refetch()}
        resourceName="audit event"
      />
    );
  const item = audit.data;
  const entityRoute = entityRoutes[item.entityType];
  return (
    <article>
      <Link className={buttonClass} href="/admin/audit">
        <ArrowLeft aria-hidden="true" className="size-4" /> Audit log
      </Link>
      <div className="mt-5">
        <p className="text-sm font-medium text-muted-foreground">Audit event #{item.id}</p>
        <h1 className="text-2xl font-semibold">{item.action.replaceAll('_', ' ')}</h1>
      </div>
      {item.redaction.applied ? (
        <p
          className="mt-4 border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950"
          role="status"
        >
          Sensitive legacy values were redacted while reading this event.
        </p>
      ) : null}
      {item.snapshots.before.isTruncated || item.snapshots.after.isTruncated ? (
        <p className="mt-4 border-l-4 border-amber-500 p-3 text-sm" role="status">
          One or more snapshots were stored in truncated form.
        </p>
      ) : null}
      <section aria-labelledby="event-summary" className="mt-6 border-y py-5">
        <h2 className="font-semibold" id="event-summary">
          Event summary
        </h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Occurred</dt>
            <dd title={item.occurredAt}>{formatDate(item.occurredAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Actor</dt>
            <dd>
              {item.actor.identifier} ({item.actor.role}, {item.actor.status})
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Result</dt>
            <dd>{item.result}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Entity</dt>
            <dd>
              {entityRoute ? (
                <Link className="underline" href={`${entityRoute}/${item.entityId}`}>
                  {item.entityType} #{item.entityId}
                </Link>
              ) : (
                `${item.entityType} #${item.entityId}`
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Request</dt>
            <dd>
              {item.method ?? 'Unknown'} {item.path ?? 'Unknown path'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Request ID</dt>
            <dd className="break-all">
              {item.requestId ? (
                <Link
                  className="underline"
                  href={`/admin/audit?requestId=${encodeURIComponent(item.requestId)}`}
                >
                  {item.requestId}
                </Link>
              ) : (
                'Not recorded'
              )}
            </dd>
          </div>
        </dl>
      </section>
      <section aria-labelledby="audit-diff" className="mt-7">
        <h2 className="text-lg font-semibold" id="audit-diff">
          Before and after
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {item.changedFields.length
            ? `Recorded fields: ${item.changedFields.join(', ')}`
            : 'No changed fields were recorded.'}
        </p>
        {item.diff.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No structural differences.</p>
        ) : (
          <div className="mt-4 overflow-x-auto border-y">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="p-3">Field</th>
                  <th className="p-3">Before</th>
                  <th className="p-3">After</th>
                  <th className="p-3">Change</th>
                </tr>
              </thead>
              <tbody>
                {item.diff.map((diff) => (
                  <tr className="border-b align-top" key={diff.path}>
                    <th className="p-3 font-medium">
                      <span>{diff.displayLabel}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {diff.path}
                      </span>
                    </th>
                    <td className="max-w-80 whitespace-pre-wrap break-all p-3">
                      {displayValue(diff.before)}
                    </td>
                    <td className="max-w-80 whitespace-pre-wrap break-all p-3">
                      {displayValue(diff.after)}
                    </td>
                    <td className="p-3">
                      {diff.changeType}
                      {diff.redacted ? ' · REDACTED' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-labelledby="sanitized-snapshots" className="mt-7">
        <h2 className="text-lg font-semibold" id="sanitized-snapshots">
          Sanitized snapshots
        </h2>
        <details className="mt-3 border-y py-3">
          <summary className="cursor-pointer text-sm font-medium">View sanitized JSON</summary>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Before</h3>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all bg-muted p-3 text-xs">
                {JSON.stringify(item.before, null, 2)}
              </pre>
            </div>
            <div>
              <h3 className="text-sm font-medium">After</h3>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all bg-muted p-3 text-xs">
                {JSON.stringify(item.after, null, 2)}
              </pre>
            </div>
          </div>
        </details>
      </section>
    </article>
  );
}
