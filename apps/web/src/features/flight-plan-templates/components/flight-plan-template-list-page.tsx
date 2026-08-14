'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileStack, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@web/components/ui/tabs';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { useDebouncedSearchValue } from '@web/lib/search';

import {
  archiveFlightPlanTemplate,
  flightPlanTemplateQueryKeys,
  getMyFlightPlanTemplates,
  getPublicFlightPlanTemplates,
  getSavedFlightPlanTemplates,
  getUsedFlightPlanTemplates,
} from '../api/flight-plan-template-api';
import {
  cancelTemplateDetail,
  invalidateTemplateLifecycle,
  mergeTemplateDetailResponse,
} from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import { readDiscoveryFilter } from '../template-discovery';
import type {
  FlightPlanTemplateListItem,
  FlightPlanTemplateListPage,
  FlightPlanTemplatePrivateListFilter,
  UsedFlightPlanTemplateListPage,
} from '../types';
import { FlightPlanTemplateDiscoveryFilters } from './flight-plan-template-discovery-filters';
import { FlightPlanTemplateResults } from './flight-plan-template-results';
import { FlightPlanTemplateUsedResults } from './flight-plan-template-used-results';
import { LazyFlightPlanTemplateDiscoveryMap } from './lazy-flight-plan-template-discovery-map';

const pageSize = 20;
const inputClassName = fieldControlStyles({ size: 'sm' });
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

type TemplateView = 'discover' | 'mine' | 'saved' | 'used';
type ParameterPatch = Readonly<Record<string, string | null>>;
type TemplateQueryData = FlightPlanTemplateListPage | UsedFlightPlanTemplateListPage;

const templateTabs: readonly Readonly<{ label: string; value: TemplateView }>[] = [
  { label: 'Khám phá', value: 'discover' },
  { label: 'Mẫu của tôi', value: 'mine' },
  { label: 'Đã lưu', value: 'saved' },
  { label: 'Đã sử dụng', value: 'used' },
];

function readView(parameters: URLSearchParams): TemplateView {
  const tab = parameters.get('tab');
  if (tab === 'mine' || tab === 'saved' || tab === 'used') return tab;
  return parameters.get('view') === 'mine' ? 'mine' : 'discover';
}

function validPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function PrivateTemplateSearch({
  initialSearch,
  onSearchChange,
}: Readonly<{ initialSearch: string; onSearchChange(value: string): void }>) {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  useEffect(() => {
    const normalized = debouncedSearch.trim().replace(/\s+/g, ' ');
    if (normalized !== initialSearch) onSearchChange(normalized);
  }, [debouncedSearch, initialSearch, onSearchChange]);
  return (
    <label className="relative block border-b py-4" htmlFor="template-library-search">
      <span className="sr-only">Tìm mẫu kế hoạch</span>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-7 size-4 text-muted-foreground"
      />
      <input
        className={`${inputClassName} pl-9`}
        id="template-library-search"
        onChange={(event) => setSearchInput(event.target.value)}
        placeholder="Tìm theo tên mẫu"
        value={searchInput}
      />
    </label>
  );
}

export function FlightPlanTemplateListPage() {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();
  const parameters = useMemo(() => new URLSearchParams(searchParamsString), [searchParamsString]);
  const view = readView(parameters);
  const discoveryFilter = useMemo(() => readDiscoveryFilter(parameters, pageSize), [parameters]);
  const privateFilter: FlightPlanTemplatePrivateListFilter = useMemo(() => {
    const search = parameters.get('search')?.trim();
    return {
      page: validPage(parameters.get('page')),
      pageSize,
      ...(search === undefined || search.length === 0 ? {} : { search }),
    };
  }, [parameters]);
  const currentSearch =
    view === 'discover' ? (discoveryFilter.q ?? '') : (privateFilter.search ?? '');
  const [archiveTarget, setArchiveTarget] = useState<FlightPlanTemplateListItem | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  const updateParameters = useCallback(
    (patch: ParameterPatch) => {
      const next = new URLSearchParams(searchParamsString);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value.length === 0) next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      router.replace(query.length === 0 ? pathname : `${pathname}?${query}`, { scroll: false });
    },
    [pathname, router, searchParamsString],
  );

  const templateQueryKey =
    view === 'discover'
      ? flightPlanTemplateQueryKeys.public(discoveryFilter)
      : view === 'mine'
        ? flightPlanTemplateQueryKeys.mine(privateFilter)
        : view === 'saved'
          ? flightPlanTemplateQueryKeys.saved(privateFilter)
          : flightPlanTemplateQueryKeys.used(privateFilter);
  const templatesQuery = useQuery<TemplateQueryData>({
    queryKey: templateQueryKey,
    queryFn: async ({ signal }): Promise<TemplateQueryData> => {
      if (view === 'discover') {
        return await getPublicFlightPlanTemplates(request, discoveryFilter, signal);
      }
      if (view === 'mine') return await getMyFlightPlanTemplates(request, privateFilter, signal);
      if (view === 'saved')
        return await getSavedFlightPlanTemplates(request, privateFilter, signal);
      return await getUsedFlightPlanTemplates(request, privateFilter, signal);
    },
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[2] === templateQueryKey[2] ? previousData : undefined,
  });
  const archiveMutation = useMutation({
    mutationFn: (id: string) => archiveFlightPlanTemplate(request, id),
    onMutate: (id) => cancelTemplateDetail(queryClient, id),
    onSuccess: async (template) => {
      setArchiveTarget(null);
      setMutationError(null);
      mergeTemplateDetailResponse(queryClient, template);
      await invalidateTemplateLifecycle(queryClient, template.id);
    },
    onError: (error: unknown) =>
      setMutationError(getFlightPlanTemplateErrorMessage(error, 'archive')),
  });
  const hasFilter =
    view === 'discover'
      ? discoveryFilter.q !== undefined ||
        discoveryFilter.category !== undefined ||
        discoveryFilter.minDistanceMeters !== undefined ||
        discoveryFilter.maxDistanceMeters !== undefined ||
        discoveryFilter.minDurationSeconds !== undefined ||
        discoveryFilter.maxDurationSeconds !== undefined
      : privateFilter.search !== undefined;
  const standardData =
    view === 'used' ? undefined : (templatesQuery.data as FlightPlanTemplateListPage | undefined);
  const usedData =
    view === 'used'
      ? (templatesQuery.data as UsedFlightPlanTemplateListPage | undefined)
      : undefined;
  const currentPage = view === 'discover' ? discoveryFilter.page : privateFilter.page;

  useEffect(() => {
    const totalPages = templatesQuery.data?.totalPages;
    if (totalPages === undefined || currentPage === 1) return;
    if (totalPages === 0) {
      updateParameters({ page: null });
      return;
    }
    if (currentPage > totalPages) updateParameters({ page: String(totalPages) });
  }, [currentPage, templatesQuery.data?.totalPages, updateParameters]);

  const clearFilters = useCallback(() => {
    updateParameters(
      view === 'discover'
        ? {
            category: null,
            maxDistanceMeters: null,
            maxDurationSeconds: null,
            minDistanceMeters: null,
            minDurationSeconds: null,
            page: null,
            q: null,
            sort: null,
          }
        : { page: null, search: null },
    );
  }, [updateParameters, view]);

  return (
    <section aria-labelledby="flight-plan-templates-heading" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="flight-plan-templates-heading">
            Mẫu kế hoạch
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Khám phá, lưu và quản lý các lộ trình có thể tái sử dụng.
          </p>
        </div>
        <Link className={primaryButtonClassName} href="/flight-plans">
          <FileStack aria-hidden="true" className="size-4" />
          Chọn kế hoạch nguồn
        </Link>
      </div>

      <Tabs
        className="mt-6"
        onValueChange={(value) => {
          const nextView = value as TemplateView;
          updateParameters({
            category: nextView === 'discover' ? parameters.get('category') : null,
            maxDistanceMeters: nextView === 'discover' ? parameters.get('maxDistanceMeters') : null,
            maxDurationSeconds:
              nextView === 'discover' ? parameters.get('maxDurationSeconds') : null,
            minDistanceMeters: nextView === 'discover' ? parameters.get('minDistanceMeters') : null,
            minDurationSeconds:
              nextView === 'discover' ? parameters.get('minDurationSeconds') : null,
            page: null,
            q: nextView === 'discover' ? parameters.get('q') : null,
            search: nextView === 'discover' ? null : parameters.get('search'),
            sort: nextView === 'discover' ? parameters.get('sort') : null,
            tab: nextView === 'discover' ? null : nextView,
            view: null,
          });
        }}
        value={view}
      >
        <TabsList aria-label="Thư viện mẫu kế hoạch" className="overflow-x-auto">
          {templateTabs.map((tab) => (
            <TabsTrigger className="whitespace-nowrap" key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {templateTabs.map((tab) => (
          <TabsContent className="pt-0" key={tab.value} value={tab.value}>
            {view !== tab.value ? null : (
              <>
                {view === 'discover' ? (
                  <FlightPlanTemplateDiscoveryFilters
                    filter={discoveryFilter}
                    initialSearch={currentSearch}
                    key={currentSearch}
                    onChange={updateParameters}
                    onSearchChange={(value) =>
                      updateParameters({ page: null, q: value.length === 0 ? null : value })
                    }
                  />
                ) : (
                  <PrivateTemplateSearch
                    initialSearch={currentSearch}
                    key={`${view}-${currentSearch}`}
                    onSearchChange={(value) =>
                      updateParameters({
                        page: null,
                        search: value.length === 0 ? null : value,
                      })
                    }
                  />
                )}

                {view !== 'discover' || standardData?.items.length === 0 ? null : (
                  <div className="mt-4">
                    <LazyFlightPlanTemplateDiscoveryMap
                      items={standardData?.items ?? []}
                      onSelect={(id) => {
                        setSelectedTemplateId(id);
                        const card = document.getElementById(`template-card-${id}`);
                        const link = card?.querySelector<HTMLElement>('a');
                        link?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        link?.focus({ preventScroll: true });
                      }}
                      selectedId={selectedTemplateId}
                    />
                  </div>
                )}

                {view === 'used' ? (
                  <FlightPlanTemplateUsedResults
                    data={usedData}
                    error={templatesQuery.isError ? templatesQuery.error : null}
                    hasFilter={hasFilter}
                    isFetching={templatesQuery.isFetching}
                    isLoading={templatesQuery.isLoading}
                    onClearFilters={clearFilters}
                    onPageChange={(page) =>
                      updateParameters({ page: page === 1 ? null : String(page) })
                    }
                    onRetry={() => void templatesQuery.refetch()}
                    page={privateFilter.page}
                  />
                ) : (
                  <FlightPlanTemplateResults
                    data={standardData}
                    error={templatesQuery.isError ? templatesQuery.error : null}
                    hasFilter={hasFilter}
                    isFetching={templatesQuery.isFetching}
                    isLoading={templatesQuery.isLoading}
                    onArchive={(template) => {
                      setMutationError(null);
                      setArchiveTarget(template);
                    }}
                    onClearFilters={clearFilters}
                    onPageChange={(page) =>
                      updateParameters({ page: page === 1 ? null : String(page) })
                    }
                    onRetry={() => void templatesQuery.refetch()}
                    onSelect={setSelectedTemplateId}
                    page={currentPage}
                    view={view}
                  />
                )}
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>

      {archiveTarget === null ? null : (
        <ConfirmationDialog
          actionLabel="Lưu trữ mẫu"
          description="Mẫu sẽ không còn được khám phá hoặc dùng để tạo kế hoạch mới. Các kế hoạch đã tạo không bị thay đổi."
          intent="default"
          onConfirm={() => archiveMutation.mutate(archiveTarget.id)}
          onOpenChange={(open) => !open && setArchiveTarget(null)}
          open
          pending={archiveMutation.isPending}
          pendingLabel="Đang lưu trữ..."
          title={`Lưu trữ mẫu ${archiveTarget.name}?`}
        >
          {mutationError === null ? null : (
            <p className="text-sm text-destructive" role="alert">
              {mutationError}
            </p>
          )}
        </ConfirmationDialog>
      )}
    </section>
  );
}
