'use client';

import { Eye, RotateCcw, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { useDebouncedSearchValue } from '@web/lib/search';

const pageSize = 25;
const textFilterKeys = ['search', 'entityId', 'requestId', 'changedField'] as const;
type AuditTextFilters = Record<(typeof textFilterKeys)[number], string>;

const emptyTextFilters: AuditTextFilters = {
  changedField: '',
  entityId: '',
  requestId: '',
  search: '',
};

function value(params: URLSearchParams, key: string): string {
  return params.get(key) ?? '';
}

function readTextFilters(params: URLSearchParams): AuditTextFilters {
  return {
    changedField: value(params, 'changedField'),
    entityId: value(params, 'entityId'),
    requestId: value(params, 'requestId'),
    search: value(params, 'search'),
  };
}

function readImmediateFilters(params: URLSearchParams): Record<string, string> {
  return Object.fromEntries(
    [...params.entries()].filter(
      ([key]) =>
        !['page', 'pageSize'].includes(key) &&
        !textFilterKeys.includes(key as (typeof textFilterKeys)[number]),
    ),
  );
}

function readPage(params: URLSearchParams): number {
  const page = Number(params.get('page') ?? '1');
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function buildQuery(
  filters: Readonly<Record<string, string>>,
  textFilters: Readonly<AuditTextFilters>,
  page: number,
): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  for (const [key, filterValue] of Object.entries(filters)) {
    if (filterValue) params.set(key, filterValue);
  }
  for (const key of textFilterKeys) {
    const filterValue = textFilters[key].trim();
    if (filterValue) params.set(key, filterValue);
  }
  return params.toString();
}

export function AdminAuditPage() {
  const { request, state } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();
  const initial = useMemo(() => new URLSearchParams(searchParamsString), [searchParamsString]);
  const [filters, setFilters] = useState(() => readImmediateFilters(initial));
  const [textInputs, setTextInputs] = useState(() => readTextFilters(initial));
  const [appliedTextFilters, setAppliedTextFilters] = useState(() => readTextFilters(initial));
  const [page, setPage] = useState(() => readPage(initial));
  const debouncedSearch = useDebouncedSearchValue(textInputs.search);
  const debouncedEntityId = useDebouncedSearchValue(textInputs.entityId);
  const debouncedRequestId = useDebouncedSearchValue(textInputs.requestId);
  const debouncedChangedField = useDebouncedSearchValue(textInputs.changedField);
  const debouncedTextFilters = useMemo<AuditTextFilters>(
    () => ({
      changedField: debouncedChangedField,
      entityId: debouncedEntityId,
      requestId: debouncedRequestId,
      search: debouncedSearch,
    }),
    [debouncedChangedField, debouncedEntityId, debouncedRequestId, debouncedSearch],
  );
  const debouncedTextKey = JSON.stringify(debouncedTextFilters);
  const appliedTextKey = JSON.stringify(appliedTextFilters);
  const currentDebouncedTextKey = useRef(debouncedTextKey);
  const pendingExternalTextKey = useRef<string | null>(null);
  const lastWrittenQuery = useRef<string | null>(null);

  useEffect(() => {
    currentDebouncedTextKey.current = debouncedTextKey;
  }, [debouncedTextKey]);

  useEffect(() => {
    if (pendingExternalTextKey.current !== null) {
      if (pendingExternalTextKey.current === debouncedTextKey) {
        pendingExternalTextKey.current = null;
      }
      return;
    }
    if (appliedTextKey === debouncedTextKey) return;
    // The debounced snapshot and its first page form one atomic URL/query state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAppliedTextFilters(debouncedTextFilters);
    setPage(1);
  }, [appliedTextKey, debouncedTextFilters, debouncedTextKey]);

  const query = useMemo(
    () => buildQuery(filters, appliedTextFilters, page),
    [appliedTextFilters, filters, page],
  );

  useEffect(() => {
    const incoming = new URLSearchParams(searchParamsString);
    const incomingTextFilters = readTextFilters(incoming);
    const incomingQuery = buildQuery(
      readImmediateFilters(incoming),
      incomingTextFilters,
      readPage(incoming),
    );
    if (lastWrittenQuery.current === incomingQuery) {
      lastWrittenQuery.current = null;
      return;
    }
    const incomingTextKey = JSON.stringify(incomingTextFilters);
    pendingExternalTextKey.current =
      incomingTextKey === currentDebouncedTextKey.current ? null : incomingTextKey;
    setFilters(readImmediateFilters(incoming));
    setTextInputs(incomingTextFilters);
    setAppliedTextFilters(incomingTextFilters);
    setPage(readPage(incoming));
  }, [searchParamsString]);

  useEffect(() => {
    if (pendingExternalTextKey.current !== null) return;
    if (searchParamsString === query) return;
    if (lastWrittenQuery.current === query) return;
    lastWrittenQuery.current = query;
    router.replace(`${pathname}?${query}`, { scroll: false });
  }, [pathname, query, router, searchParamsString]);

  const audit = useQuery({
    queryFn: ({ signal }) => listAuditLogs(request, query, signal),
    queryKey: adminKeys.auditList(query),
    placeholderData: (previousData) => previousData,
  });
  const options = useQuery({
    queryFn: () => getAuditOptions(request),
    queryKey: adminKeys.auditOptions(),
  });
  if (state.status !== 'authenticated') return null;

  const setFilter = (key: string, filterValue: string) => {
    setFilters((current) => ({ ...current, [key]: filterValue }));
    setPage(1);
  };
  const setTextInput = (key: keyof AuditTextFilters, filterValue: string) => {
    pendingExternalTextKey.current = null;
    setTextInputs((current) => ({ ...current, [key]: filterValue }));
  };
  const hasFilters =
    Object.values(filters).some(Boolean) || Object.values(appliedTextFilters).some(Boolean);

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
            onChange={(event) => setTextInput('search', event.target.value)}
            placeholder="Actor, entity ID, or request ID"
            value={textInputs.search}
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
            onChange={(event) => setTextInput('entityId', event.target.value)}
            placeholder="Entity ID"
            value={textInputs.entityId}
          />
        </label>
        <label>
          <span className="sr-only">Request ID</span>
          <input
            className={inputClass}
            onChange={(event) => setTextInput('requestId', event.target.value)}
            placeholder="Request ID"
            value={textInputs.requestId}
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
            onChange={(event) => setTextInput('changedField', event.target.value)}
            placeholder="Changed field"
            value={textInputs.changedField}
          />
        </label>
        <button
          className={buttonClass}
          disabled={!hasFilters}
          onClick={() => {
            pendingExternalTextKey.current = null;
            setFilters({});
            setTextInputs(emptyTextFilters);
            setAppliedTextFilters(emptyTextFilters);
            setPage(1);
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
          setPage={setPage}
          total={audit.data.total}
        />
      ) : null}
    </section>
  );
}
