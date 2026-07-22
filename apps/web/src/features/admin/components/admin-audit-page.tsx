'use client';

import { Eye, RotateCcw, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import {
  adminKeys,
  getAdminErrorMessage,
  getAuditOptions,
  listAuditLogs,
} from '@web/features/admin/api/admin-api';
import {
  buttonClass,
  EmptyState,
  ErrorState,
  formatDate,
  inputClass,
  Pagination,
} from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';

const pageSize = 25;

function value(params: URLSearchParams, key: string): string {
  return params.get(key) ?? '';
}

export function AdminAuditPage() {
  const { request, state } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initial = useMemo(() => new URLSearchParams(searchParams.toString()), [searchParams]);
  const [filters, setFilters] = useState(() => Object.fromEntries(initial.entries()));
  const [search, setSearch] = useState(value(initial, 'search'));

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) => ({ ...current, page: '1', search: search.trim() }));
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    params.set('page', filters.page || '1');
    params.set('pageSize', String(pageSize));
    for (const [key, filterValue] of Object.entries(filters)) {
      if (!['page', 'pageSize'].includes(key) && filterValue) params.set(key, filterValue);
    }
    return params.toString();
  }, [filters]);

  useEffect(() => {
    router.replace(`${pathname}?${query}`, { scroll: false });
  }, [pathname, query, router]);

  const audit = useQuery({
    queryFn: () => listAuditLogs(request, query),
    queryKey: adminKeys.auditList(query),
  });
  const options = useQuery({
    queryFn: () => getAuditOptions(request),
    queryKey: adminKeys.auditOptions(),
  });
  if (state.status !== 'authenticated') return null;

  const setFilter = (key: string, filterValue: string) =>
    setFilters((current) => ({ ...current, [key]: filterValue, page: '1' }));
  const page = Number(filters.page || '1');
  const hasFilters = Object.entries(filters).some(
    ([key, filterValue]) => !['page', 'pageSize'].includes(key) && Boolean(filterValue),
  );

  return (
    <section>
      <div>
        <p className="text-sm font-medium text-muted-foreground">Governance and traceability</p>
        <h1 className="text-2xl font-semibold">Audit log</h1>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-4">
        <label className="relative lg:col-span-2">
          <span className="sr-only">Search audit events</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Actor, entity ID, or request ID"
            value={search}
          />
        </label>
        <label>
          <span className="sr-only">Filter by action</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('action', event.target.value)}
            value={filters.action ?? ''}
          >
            <option value="">All actions</option>
            {options.data?.actions.map((action) => (
              <option key={action} value={action}>
                {action.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Filter by result</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('result', event.target.value)}
            value={filters.result ?? ''}
          >
            <option value="">All results</option>
            {options.data?.results.map((result) => (
              <option key={result} value={result}>
                {result}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Filter by entity type</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('entityType', event.target.value)}
            value={filters.entityType ?? ''}
          >
            <option value="">All entity types</option>
            {options.data?.entityTypes.map((entity) => (
              <option key={entity} value={entity}>
                {entity.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Filter by module</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('module', event.target.value)}
            value={filters.module ?? ''}
          >
            <option value="">All modules</option>
            {options.data?.modules.map((module) => (
              <option key={module} value={module}>
                {module.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Entity ID</span>
          <input
            className={inputClass}
            onChange={(event) => setFilter('entityId', event.target.value.trim())}
            placeholder="Entity ID"
            value={filters.entityId ?? ''}
          />
        </label>
        <label>
          <span className="sr-only">Request ID</span>
          <input
            className={inputClass}
            onChange={(event) => setFilter('requestId', event.target.value.trim())}
            placeholder="Request ID"
            value={filters.requestId ?? ''}
          />
        </label>
        <label>
          <span className="text-xs text-muted-foreground">From</span>
          <input
            className={inputClass}
            onChange={(event) =>
              setFilter(
                'dateFrom',
                event.target.value ? new Date(`${event.target.value}T00:00:00Z`).toISOString() : '',
              )
            }
            type="date"
          />
        </label>
        <label>
          <span className="text-xs text-muted-foreground">To</span>
          <input
            className={inputClass}
            onChange={(event) =>
              setFilter(
                'dateTo',
                event.target.value
                  ? new Date(`${event.target.value}T23:59:59.999Z`).toISOString()
                  : '',
              )
            }
            type="date"
          />
        </label>
        <label>
          <span className="sr-only">Changed field</span>
          <input
            className={inputClass}
            onChange={(event) => setFilter('changedField', event.target.value.trim())}
            placeholder="Changed field"
            value={filters.changedField ?? ''}
          />
        </label>
        <button
          className={buttonClass}
          disabled={!hasFilters}
          onClick={() => {
            setFilters({ page: '1' });
            setSearch('');
          }}
          type="button"
        >
          <RotateCcw aria-hidden="true" className="size-4" /> Reset filters
        </button>
      </div>

      <div className="mt-5 min-h-48 border-y">
        {audit.isPending ? <CollectionSkeleton label="Loading audit events" /> : null}
        {audit.isError ? (
          <ErrorState
            message={getAdminErrorMessage(audit.error)}
            retry={() => void audit.refetch()}
          />
        ) : null}
        {audit.data?.items.length === 0 ? (
          <EmptyState>
            {hasFilters
              ? 'No audit events match these filters.'
              : 'No audit events have been recorded.'}
          </EmptyState>
        ) : null}
        {audit.data && audit.data.items.length > 0 ? (
          <>
            <ul className="divide-y md:hidden" data-testid="admin-audit-mobile-list">
              {audit.data.items.map((item) => (
                <li className="space-y-4 py-5" key={item.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{item.action.replaceAll('_', ' ')}</p>
                      <p className="text-sm text-muted-foreground">{formatDate(item.occurredAt)}</p>
                    </div>
                    <span className="text-sm font-medium">{item.result}</span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Actor</dt>
                      <dd className="break-all">{item.actor.identifier}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Entity</dt>
                      <dd>
                        {item.entityType.replaceAll('_', ' ')} #{item.entityId}
                      </dd>
                    </div>
                  </dl>
                  <Link className={buttonClass} href={`/admin/audit/${item.id}`}>
                    <Eye aria-hidden="true" className="size-4" /> View event
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-audit-table">
              <table className="w-full min-w-[70rem] text-left text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">Actor</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Entity</th>
                    <th className="p-3">Result</th>
                    <th className="p-3">Changed fields</th>
                    <th className="p-3">Request ID</th>
                    <th className="p-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.data.items.map((item) => (
                    <tr className="border-b align-top" key={item.id}>
                      <td className="whitespace-nowrap p-3">{formatDate(item.occurredAt)}</td>
                      <td className="p-3">
                        <p className="font-medium">{item.actor.identifier}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.actor.role} | {item.actor.status}
                        </p>
                      </td>
                      <td className="p-3">{item.action.replaceAll('_', ' ')}</td>
                      <td className="p-3">
                        {item.entityType.replaceAll('_', ' ')} #{item.entityId}
                      </td>
                      <td className="p-3">
                        <span className="font-medium">{item.result}</span>
                      </td>
                      <td className="max-w-64 p-3">
                        {item.changedFields.length ? item.changedFields.join(', ') : 'None'}
                      </td>
                      <td className="max-w-52 break-all p-3">{item.requestId ?? 'Not recorded'}</td>
                      <td className="p-3">
                        <Link
                          aria-label={`View audit event ${item.id}`}
                          className={buttonClass}
                          href={`/admin/audit/${item.id}`}
                        >
                          <Eye aria-hidden="true" className="size-4" /> View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
      {audit.data ? (
        <Pagination
          page={page}
          pageSize={audit.data.pageSize}
          setPage={(next) => setFilters((current) => ({ ...current, page: String(next) }))}
          total={audit.data.total}
        />
      ) : null}
    </section>
  );
}
