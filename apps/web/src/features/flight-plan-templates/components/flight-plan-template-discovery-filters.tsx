'use client';

import { RotateCcw, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useDebouncedSearchValue } from '@web/lib/search';

import { flightPlanTemplateCategories } from '../validation/flight-plan-template-schemas';
import type { FlightPlanTemplateDiscoveryFilter } from '../types';

type FilterPatch = Readonly<Record<string, string | null>>;

function rangeValue(minimum?: number, maximum?: number): string {
  if (minimum === undefined && maximum === undefined) return 'ANY';
  if (minimum === undefined) return `MAX:${maximum}`;
  if (maximum === undefined) return `MIN:${minimum}`;
  return `BETWEEN:${minimum}:${maximum}`;
}

function rangePatch(value: string, minimumKey: string, maximumKey: string): FilterPatch {
  const [kind, first, second] = value.split(':');
  return {
    [minimumKey]: kind === 'MIN' || kind === 'BETWEEN' ? (first ?? null) : null,
    [maximumKey]: kind === 'MAX' ? (first ?? null) : kind === 'BETWEEN' ? (second ?? null) : null,
    page: null,
  };
}

function distanceLabel(minimum?: number, maximum?: number): string {
  if (minimum === undefined) return `Dưới ${String((maximum ?? 0) / 1_000)} km`;
  if (maximum === undefined) return `Từ ${String(minimum / 1_000)} km`;
  return `${String(minimum / 1_000)} - ${String(maximum / 1_000)} km`;
}

function durationLabel(minimum?: number, maximum?: number): string {
  if (minimum === undefined) return `Dưới ${String((maximum ?? 0) / 60)} phút`;
  if (maximum === undefined) return `Từ ${String(minimum / 60)} phút`;
  return `${String(minimum / 60)} - ${String(maximum / 60)} phút`;
}

export function FlightPlanTemplateDiscoveryFilters({
  filter,
  initialSearch,
  onChange,
  onSearchChange,
}: Readonly<{
  filter: FlightPlanTemplateDiscoveryFilter;
  initialSearch: string;
  onChange(patch: FilterPatch): void;
  onSearchChange(value: string): void;
}>) {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  useEffect(() => {
    const normalized = debouncedSearch.trim().replace(/\s+/g, ' ');
    if (normalized !== initialSearch) onSearchChange(normalized);
  }, [debouncedSearch, initialSearch, onSearchChange]);
  const activeFilters: readonly Readonly<{ label: string; patch: FilterPatch }>[] = [
    ...(initialSearch.length === 0
      ? []
      : [{ label: `Từ khóa: ${initialSearch}`, patch: { page: null, q: null } }]),
    ...(filter.category === undefined
      ? []
      : [
          {
            label:
              flightPlanTemplateCategories.find((item) => item.value === filter.category)?.label ??
              filter.category,
            patch: { category: null, page: null },
          },
        ]),
    ...(filter.minDistanceMeters === undefined && filter.maxDistanceMeters === undefined
      ? []
      : [
          {
            label: `Khoảng cách: ${distanceLabel(filter.minDistanceMeters, filter.maxDistanceMeters)}`,
            patch: { maxDistanceMeters: null, minDistanceMeters: null, page: null },
          },
        ]),
    ...(filter.minDurationSeconds === undefined && filter.maxDurationSeconds === undefined
      ? []
      : [
          {
            label: `Thời lượng: ${durationLabel(filter.minDurationSeconds, filter.maxDurationSeconds)}`,
            patch: { maxDurationSeconds: null, minDurationSeconds: null, page: null },
          },
        ]),
    ...(filter.sort === 'NEWEST'
      ? []
      : [
          {
            label: 'Được dùng nhiều nhất',
            patch: { page: null, sort: null },
          },
        ]),
  ];

  return (
    <div className="border-b py-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(14rem,1fr)_repeat(4,minmax(9rem,auto))]">
        <label className="relative block" htmlFor="template-search">
          <span className="sr-only">Tìm mẫu theo tên hoặc địa điểm</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground"
          />
          <input
            className={`${fieldControlStyles({ size: 'sm' })} pl-9`}
            id="template-search"
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Tìm theo tên hoặc địa điểm"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Danh mục</span>
          <select
            aria-label="Danh mục"
            className={fieldControlStyles({ size: 'sm' })}
            onChange={(event) =>
              onChange({
                category: event.target.value.length === 0 ? null : event.target.value,
                page: null,
              })
            }
            value={filter.category ?? ''}
          >
            <option value="">Mọi danh mục</option>
            {flightPlanTemplateCategories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Khoảng cách</span>
          <select
            aria-label="Khoảng cách"
            className={fieldControlStyles({ size: 'sm' })}
            onChange={(event) =>
              onChange(rangePatch(event.target.value, 'minDistanceMeters', 'maxDistanceMeters'))
            }
            value={rangeValue(filter.minDistanceMeters, filter.maxDistanceMeters)}
          >
            <option value="ANY">Mọi khoảng cách</option>
            <option value="MAX:1000">Dưới 1 km</option>
            <option value="BETWEEN:1000:5000">1 - 5 km</option>
            <option value="MIN:5000">Từ 5 km</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Thời lượng</span>
          <select
            aria-label="Thời lượng"
            className={fieldControlStyles({ size: 'sm' })}
            onChange={(event) =>
              onChange(rangePatch(event.target.value, 'minDurationSeconds', 'maxDurationSeconds'))
            }
            value={rangeValue(filter.minDurationSeconds, filter.maxDurationSeconds)}
          >
            <option value="ANY">Mọi thời lượng</option>
            <option value="MAX:600">Dưới 10 phút</option>
            <option value="BETWEEN:600:1800">10 - 30 phút</option>
            <option value="MIN:1800">Từ 30 phút</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Sắp xếp</span>
          <select
            aria-label="Sắp xếp"
            className={fieldControlStyles({ size: 'sm' })}
            onChange={(event) => onChange({ page: null, sort: event.target.value })}
            value={filter.sort}
          >
            <option value="NEWEST">Mới công bố</option>
            <option value="MOST_SAVED">Được lưu nhiều nhất</option>
            <option value="MOST_USED">Được dùng nhiều nhất</option>
          </select>
        </label>
      </div>
      {activeFilters.length === 0 ? null : (
        <div aria-label="Bộ lọc đang áp dụng" className="mt-3 flex flex-wrap gap-2">
          {activeFilters.map((activeFilter) => (
            <button
              aria-label={`Bỏ bộ lọc ${activeFilter.label}`}
              className="inline-flex min-h-11 items-center gap-2 border px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-10"
              key={activeFilter.label}
              onClick={() => {
                if (activeFilter.patch.q === null) setSearchInput('');
                onChange(activeFilter.patch);
              }}
              type="button"
            >
              {activeFilter.label}
              <X aria-hidden="true" className="size-3.5" />
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <Button
          onClick={() => {
            setSearchInput('');
            onChange({
              category: null,
              maxDistanceMeters: null,
              maxDurationSeconds: null,
              minDistanceMeters: null,
              minDurationSeconds: null,
              page: null,
              q: null,
              sort: null,
            });
          }}
          size="sm"
          type="button"
        >
          <RotateCcw aria-hidden="true" className="size-4" /> Đặt lại bộ lọc
        </Button>
      </div>
    </div>
  );
}
