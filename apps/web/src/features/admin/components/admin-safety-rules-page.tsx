'use client';

import { Eye, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  createAdminSafetyRule,
  getAdminErrorMessage,
  listAdminSafetyRules,
  type SafetyRuleDraftInput,
} from '@web/features/admin/api/admin-api';
import { AdminSafetyRuleForm } from '@web/features/admin/components/admin-safety-rule-form';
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
          <p className="text-sm font-medium text-muted-foreground">Analysis governance</p>
          <h1 className="text-2xl font-semibold">Safety rules</h1>
        </div>
        <button
          className={primaryButtonClass}
          onClick={() => {
            create.reset();
            setCreating(true);
          }}
          type="button"
        >
          <Plus aria-hidden="true" className="size-4" /> Create draft
        </button>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(14rem,1fr)_10rem_11rem_13rem_10rem]">
        <label className="relative">
          <span className="sr-only">Search safety rules</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Search name or version"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Filter by version</span>
          <input
            className={inputClass}
            onChange={(event) => {
              setVersionInput(event.target.value);
            }}
            placeholder="Version"
            value={versionInput}
          />
        </label>
        <label>
          <span className="sr-only">Filter by lifecycle</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            value={status}
          >
            <option value="">All lifecycles</option>
            <option>DRAFT</option>
            <option>PUBLISHED</option>
            <option>ARCHIVED</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Effective at</span>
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
          <span className="sr-only">Sort safety rules</span>
          <select
            className={inputClass}
            onChange={(event) => setSort(event.target.value)}
            value={sort}
          >
            <option value="newest">Newest</option>
            <option value="effective">Effective date</option>
            <option value="version">Version</option>
          </select>
        </label>
      </div>
      <div className="mt-5">
        {rules.isLoading ? (
          <CollectionSkeleton label="Loading safety rules" />
        ) : rules.isError ? (
          <ErrorState
            message={getAdminErrorMessage(rules.error)}
            retry={() => void rules.refetch()}
          />
        ) : !rules.data ? null : rules.data.items.length === 0 ? (
          <EmptyState>No safety rule sets match these filters.</EmptyState>
        ) : (
          <>
            <ul className="divide-y border-y md:hidden" data-testid="admin-rules-mobile-list">
              {rules.data.items.map((item) => (
                <li className="space-y-4 py-5" key={item.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{item.displayName}</p>
                      <p className="text-sm text-muted-foreground">{item.version}</p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Rules</dt>
                      <dd>
                        {item.counts.ruleCount} total, {item.counts.blockerCount} blockers
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Effective</dt>
                      <dd>{formatDate(item.effectiveFrom)}</dd>
                    </div>
                  </dl>
                  <Link className={buttonClass} href={`/admin/safety-rules/${item.id}`}>
                    <Eye aria-hidden="true" className="size-4" /> View
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-rules-table">
              <table className="w-full min-w-[76rem] border-collapse text-left text-sm">
                <thead className="border-y bg-muted/50">
                  <tr>
                    <th className="p-3">Rule set</th>
                    <th className="p-3">Lifecycle</th>
                    <th className="p-3">Effective window</th>
                    <th className="p-3">Rules</th>
                    <th className="p-3">Policy versions</th>
                    <th className="p-3">Hash</th>
                    <th className="p-3">Updated</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.data.items.map((item) => (
                    <tr className="border-b" key={item.id}>
                      <td className="p-3">
                        <p className="font-medium">{item.displayName}</p>
                        <p className="text-muted-foreground">{item.version}</p>
                      </td>
                      <td className="p-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="p-3">
                        <p>{formatDate(item.effectiveFrom)}</p>
                        <p className="text-muted-foreground">
                          to {formatDate(item.effectiveUntil)}
                        </p>
                      </td>
                      <td className="p-3">
                        {item.counts.ruleCount} total / {item.counts.blockerCount} blockers /{' '}
                        {item.counts.penaltyCount} penalties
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
                          View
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
          title="Create safety rule draft"
        >
          <p className="mb-5 text-sm text-muted-foreground">
            Drafts are not used by analyses until they pass preview validation and are explicitly
            published.
          </p>
          <AdminSafetyRuleForm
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
