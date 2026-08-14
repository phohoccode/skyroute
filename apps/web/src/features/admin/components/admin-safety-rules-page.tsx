'use client';

import { Eye, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  createAdminSafetyRule,
  getAdminSafetyFindingCatalog,
  getAdminErrorMessage,
  listAdminSafetyRules,
  type SafetyRuleDraftInput,
} from '@web/features/admin/api/admin-api';
import { AdminSafetyRuleForm } from '@web/features/admin/components/admin-safety-rule-form';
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

export function AdminSafetyRulesPage() {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [versionInput, setVersionInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const debouncedVersion = useDebouncedSearchValue(versionInput);
  const [status, setStatus] = useState('');
  const [effectiveAt, setEffectiveAt] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(
    `${debouncedSearch}\u0000${debouncedVersion}`,
    page,
    setPage,
  );
  const [creating, setCreating] = useState(false);
  const query = new URLSearchParams({
    page: String(queryPage),
    pageSize: '25',
    sort,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(debouncedVersion ? { version: debouncedVersion } : {}),
    ...(status ? { status } : {}),
    ...(effectiveAt ? { effectiveAt: new Date(effectiveAt).toISOString() } : {}),
  }).toString();
  const rules = useQuery({
    queryFn: ({ signal }) => listAdminSafetyRules(request, query, signal),
    queryKey: adminKeys.safetyRuleList(query),
    placeholderData: (previousData) => previousData,
  });
  const findingCatalog = useQuery({
    enabled: creating,
    queryFn: () => getAdminSafetyFindingCatalog(request),
    queryKey: adminKeys.safetyFindingCatalog(),
  });
  const create = useMutation({
    mutationFn: (input: SafetyRuleDraftInput) => createAdminSafetyRule(request, input),
    onSuccess: async () => {
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: adminKeys.safetyRules() });
    },
  });
  if (state.status !== 'authenticated') return null;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Quản trị phân tích</p>
          <h1 className="text-2xl font-semibold">Quy tắc an toàn</h1>
        </div>
        <button
          className={primaryButtonClass}
          onClick={() => {
            create.reset();
            setCreating(true);
          }}
          type="button"
        >
          <Plus aria-hidden="true" className="size-4" /> Tạo bản nháp
        </button>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(14rem,1fr)_10rem_11rem_13rem_10rem]">
        <label className="relative">
          <span className="sr-only">Tìm quy tắc an toàn</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Tìm theo tên hoặc phiên bản"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Lọc theo phiên bản</span>
          <input
            className={inputClass}
            onChange={(event) => {
              setVersionInput(event.target.value);
            }}
            placeholder="Phiên bản"
            value={versionInput}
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
            <option value="PUBLISHED">Đã phát hành</option>
            <option value="ARCHIVED">Đã lưu trữ</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Có hiệu lực tại</span>
          <input
            className={inputClass}
            onChange={(event) => {
              setEffectiveAt(event.target.value);
              setPage(1);
            }}
            type="datetime-local"
            value={effectiveAt}
          />
        </label>
        <label>
          <span className="sr-only">Sắp xếp quy tắc an toàn</span>
          <select
            className={inputClass}
            onChange={(event) => setSort(event.target.value)}
            value={sort}
          >
            <option value="newest">Mới nhất</option>
            <option value="effective">Ngày hiệu lực</option>
            <option value="version">Phiên bản</option>
          </select>
        </label>
      </div>
      <div className="mt-5">
        {rules.isLoading ? (
          <CollectionSkeleton label="Đang tải quy tắc an toàn" />
        ) : rules.isError ? (
          <ErrorState
            message={getAdminErrorMessage(rules.error)}
            retry={() => void rules.refetch()}
          />
        ) : !rules.data ? null : rules.data.items.length === 0 ? (
          <EmptyState>Không có bộ quy tắc an toàn phù hợp bộ lọc.</EmptyState>
        ) : (
          <>
            <ul className="divide-y border-y md:hidden" data-testid="admin-rules-mobile-list">
              {rules.data.items.map((item) => (
                <li className="space-y-4 py-5" key={item.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{item.displayName}</p>
                      <p className="text-sm text-muted-foreground">Phiên bản {item.version}</p>
                    </div>
                    <span className="flex flex-wrap justify-end gap-2">
                      <StatusBadge status={item.status} />
                      <EffectiveWindowBadge
                        effectiveFrom={item.effectiveFrom}
                        effectiveUntil={item.effectiveUntil}
                      />
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Quy tắc</dt>
                      <dd>
                        {item.counts.ruleCount} tổng cộng, {item.counts.blockerCount} quy tắc chặn
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Đang có hiệu lực</dt>
                      <dd>{formatDate(item.effectiveFrom)}</dd>
                    </div>
                  </dl>
                  <Link className={buttonClass} href={`/admin/safety-rules/${item.id}`}>
                    <Eye aria-hidden="true" className="size-4" /> Xem
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-rules-table">
              <table className="w-full min-w-[76rem] border-collapse text-left text-sm">
                <thead className="border-y bg-muted/50">
                  <tr>
                    <th className="p-3">Bộ quy tắc</th>
                    <th className="p-3">Vòng đời</th>
                    <th className="p-3">Khoảng hiệu lực</th>
                    <th className="p-3">Quy tắc</th>
                    <th className="p-3">Phiên bản chính sách</th>
                    <th className="p-3">Hash</th>
                    <th className="p-3">Đã cập nhật</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.data.items.map((item) => (
                    <tr className="border-b" key={item.id}>
                      <td className="p-3">
                        <p className="font-medium">{item.displayName}</p>
                        <p className="text-muted-foreground">Phiên bản {item.version}</p>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <StatusBadge status={item.status} />
                          <EffectiveWindowBadge
                            effectiveFrom={item.effectiveFrom}
                            effectiveUntil={item.effectiveUntil}
                          />
                        </div>
                      </td>
                      <td className="p-3">
                        <p>{formatDate(item.effectiveFrom)}</p>
                        <p className="text-muted-foreground">
                          đến {formatDate(item.effectiveUntil)}
                        </p>
                      </td>
                      <td className="p-3">
                        {item.counts.ruleCount} tổng cộng / {item.counts.blockerCount} quy tắc chặn
                        / {item.counts.penaltyCount} quy tắc trừ điểm
                      </td>
                      <td className="p-3">
                        <p>{item.scoreFormulaVersion}</p>
                        <p className="text-muted-foreground">{item.statusPolicyVersion}</p>
                      </td>
                      <td className="p-3 font-mono text-xs">
                        {item.canonicalHash.slice(0, 12)}...
                      </td>
                      <td className="p-3">{formatDate(item.updatedAt)}</td>
                      <td className="p-3 text-right">
                        <Link className={buttonClass} href={`/admin/safety-rules/${item.id}`}>
                          <Eye aria-hidden="true" className="size-4" />
                          Xem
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
      {rules.data ? (
        <Pagination
          page={queryPage}
          pageSize={rules.data.pageSize}
          setPage={setPage}
          total={rules.data.total}
        />
      ) : null}
      {creating ? (
        <AdminDialog
          close={() => {
            if (!create.isPending) setCreating(false);
          }}
          description="Phân tích không dùng bản nháp cho đến khi bản nháp được kiểm tra và phát hành."
          pending={create.isPending}
          size="lg"
          title="Tạo bản nháp quy tắc an toàn"
        >
          <AdminSafetyRuleForm
            findingCatalog={findingCatalog.data?.items}
            findingCatalogError={findingCatalog.isError}
            findingCatalogLoading={findingCatalog.isLoading}
            pending={create.isPending}
            retryFindingCatalog={() => void findingCatalog.refetch()}
            serverError={create.isError ? create.error : undefined}
            submit={(input) => create.mutate(input)}
          />
        </AdminDialog>
      ) : null}
    </section>
  );
}
