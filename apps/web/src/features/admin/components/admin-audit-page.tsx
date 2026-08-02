'use client';

import { Eye, RotateCcw, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useRouter } from 'nextjs-toploader/app';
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
import { getStatusLabel } from '@web/content/vi/common';
import { getAuditFieldLabel } from '@web/features/admin/presentation/admin-code-presentations';
import { useDebouncedSearchValue } from '@web/lib/search';
import { StatusBadge } from '@web/components/status/status-badge';
import { getRolePresentation } from '@web/components/status/access-status-presentations';
import {
  getAuditResultPresentation,
  getUserStatusPresentation,
} from '@web/features/admin/status/admin-status-presentations';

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
        <p className="text-sm font-medium text-muted-foreground">Quản trị và truy vết</p>
        <h1 className="text-2xl font-semibold">Nhật ký kiểm toán</h1>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-4">
        <label className="relative lg:col-span-2">
          <span className="sr-only">Tìm sự kiện kiểm toán</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => setTextInput('search', event.target.value)}
            placeholder="Người thực hiện, ID đối tượng hoặc ID yêu cầu"
            value={textInputs.search}
          />
        </label>
        <label>
          <span className="sr-only">Lọc theo thao tác</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('action', event.target.value)}
            value={filters.action ?? ''}
          >
            <option value="">Tất cả thao tác</option>
            {options.data?.actions.map((action) => (
              <option key={action} value={action}>
                {getStatusLabel(action)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Lọc theo kết quả</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('result', event.target.value)}
            value={filters.result ?? ''}
          >
            <option value="">Tất cả kết quả</option>
            {options.data?.results.map((result) => (
              <option key={result} value={result}>
                {getStatusLabel(result)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Lọc theo loại đối tượng</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('entityType', event.target.value)}
            value={filters.entityType ?? ''}
          >
            <option value="">Tất cả loại đối tượng</option>
            {options.data?.entityTypes.map((entity) => (
              <option key={entity} value={entity}>
                {getStatusLabel(entity)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Lọc theo module</span>
          <select
            className={inputClass}
            onChange={(event) => setFilter('module', event.target.value)}
            value={filters.module ?? ''}
          >
            <option value="">Tất cả module</option>
            {options.data?.modules.map((module) => (
              <option key={module} value={module}>
                {getStatusLabel(module)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">ID đối tượng</span>
          <input
            className={inputClass}
            onChange={(event) => setTextInput('entityId', event.target.value)}
            placeholder="ID đối tượng"
            value={textInputs.entityId}
          />
        </label>
        <label>
          <span className="sr-only">ID yêu cầu</span>
          <input
            className={inputClass}
            onChange={(event) => setTextInput('requestId', event.target.value)}
            placeholder="ID yêu cầu"
            value={textInputs.requestId}
          />
        </label>
        <label>
          <span className="text-xs text-muted-foreground">Từ</span>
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
          <span className="text-xs text-muted-foreground">Đến</span>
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
          <span className="sr-only">Trường đã thay đổi</span>
          <input
            className={inputClass}
            onChange={(event) => setTextInput('changedField', event.target.value)}
            placeholder="Trường đã thay đổi"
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
          <RotateCcw aria-hidden="true" className="size-4" /> Đặt lại bộ lọc
        </button>
      </div>

      <div className="mt-5 min-h-48 border-y">
        {audit.isPending ? <CollectionSkeleton label="Đang tải sự kiện kiểm toán" /> : null}
        {audit.isError ? (
          <ErrorState
            message={getAdminErrorMessage(audit.error)}
            retry={() => void audit.refetch()}
          />
        ) : null}
        {audit.data?.items.length === 0 ? (
          <EmptyState>
            {hasFilters
              ? 'Không có sự kiện kiểm toán phù hợp bộ lọc.'
              : 'Chưa ghi nhận sự kiện kiểm toán.'}
          </EmptyState>
        ) : null}
        {audit.data && audit.data.items.length > 0 ? (
          <>
            <ul className="divide-y md:hidden" data-testid="admin-audit-mobile-list">
              {audit.data.items.map((item) => (
                <li className="space-y-4 py-5" key={item.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{getStatusLabel(item.action)}</p>
                      <p className="text-sm text-muted-foreground">{formatDate(item.occurredAt)}</p>
                    </div>
                    <StatusBadge presentation={getAuditResultPresentation(item.result)} />
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Người thực hiện</dt>
                      <dd className="break-all">{item.actor.identifier}</dd>
                      <dd className="mt-1 flex flex-wrap gap-1">
                        <StatusBadge presentation={getRolePresentation(item.actor.role)} />
                        <StatusBadge presentation={getUserStatusPresentation(item.actor.status)} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Đối tượng</dt>
                      <dd>
                        {getStatusLabel(item.entityType)} #{item.entityId}
                      </dd>
                    </div>
                  </dl>
                  <Link className={buttonClass} href={`/admin/audit/${item.id}`}>
                    <Eye aria-hidden="true" className="size-4" /> Xem sự kiện
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-audit-table">
              <table className="w-full min-w-[70rem] text-left text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="p-3">Thời điểm</th>
                    <th className="p-3">Người thực hiện</th>
                    <th className="p-3">Thao tác</th>
                    <th className="p-3">Đối tượng</th>
                    <th className="p-3">Kết quả</th>
                    <th className="p-3">Trường đã thay đổi</th>
                    <th className="p-3">ID yêu cầu</th>
                    <th className="p-3">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.data.items.map((item) => (
                    <tr className="border-b align-top" key={item.id}>
                      <td className="whitespace-nowrap p-3">{formatDate(item.occurredAt)}</td>
                      <td className="p-3">
                        <p className="font-medium">{item.actor.identifier}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <StatusBadge presentation={getRolePresentation(item.actor.role)} />
                          <StatusBadge
                            presentation={getUserStatusPresentation(item.actor.status)}
                          />
                        </div>
                      </td>
                      <td className="p-3">{getStatusLabel(item.action)}</td>
                      <td className="p-3">
                        {getStatusLabel(item.entityType)} #{item.entityId}
                      </td>
                      <td className="p-3">
                        <StatusBadge presentation={getAuditResultPresentation(item.result)} />
                      </td>
                      <td className="max-w-64 p-3">
                        {item.changedFields.length
                          ? item.changedFields.map(getAuditFieldLabel).join(', ')
                          : 'Không có'}
                      </td>
                      <td className="max-w-52 break-all p-3">
                        {item.requestId ?? 'Không được ghi nhận'}
                      </td>
                      <td className="p-3">
                        <Link
                          aria-label={`Xem sự kiện kiểm toán ${item.id}`}
                          className={buttonClass}
                          href={`/admin/audit/${item.id}`}
                        >
                          <Eye aria-hidden="true" className="size-4" /> Xem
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
