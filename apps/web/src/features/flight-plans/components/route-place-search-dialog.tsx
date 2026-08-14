'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, LoaderCircle, MapPin, Search } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@web/components/ui/dialog';
import { buttonStyles } from '@web/components/ui/button';
import { Input } from '@web/components/ui/form-controls';
import { ApiClientError } from '@web/features/auth/api/api-client';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import {
  geocodingQueryKeys,
  searchPlaces,
  type GeocodingProximity,
  type GeocodingSearchItem,
} from '@web/features/geocoding/api/geocoding-api';
import { useDebouncedSearchValue } from '@web/lib/search';
import { cn } from '@web/lib/utils';

const minimumQueryLength = 3;

function resultContext(item: GeocodingSearchItem): string {
  const seen = new Set<string>();
  return [item.district, item.locality, item.region, item.country]
    .flatMap((part) => {
      const normalized = part?.trim();
      if (normalized === undefined || normalized.length === 0 || seen.has(normalized)) return [];
      seen.add(normalized);
      return [normalized];
    })
    .join(' · ');
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError && error.options.code === 'GEOCODING_RATE_LIMITED') {
    const retry = error.options.retryAfterSeconds;
    return retry === undefined
      ? 'Bạn đã tìm kiếm quá nhanh. Hãy thử lại sau.'
      : `Bạn đã tìm kiếm quá nhanh. Hãy thử lại sau ${retry} giây.`;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Thiết bị đang ngoại tuyến. Kiểm tra kết nối mạng rồi thử lại.';
  }
  return 'Chưa thể tìm địa điểm lúc này. Hãy thử lại.';
}

type RoutePlaceSearchDialogProps = Readonly<{
  disabled: boolean;
  onSelect(item: GeocodingSearchItem): void;
  proximity: GeocodingProximity | null;
}>;

export function RoutePlaceSearchDialog({
  disabled,
  onSelect,
  proximity,
}: RoutePlaceSearchDialogProps) {
  const { request } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [searchProximity, setSearchProximity] = useState<GeocodingProximity | null>(null);
  const retryInFlightRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const id = useId().replaceAll(':', '');
  const listId = `${id}-results`;
  const statusId = `${id}-status`;
  const debouncedQuery = useDebouncedSearchValue(query);
  const normalizedQuery = debouncedQuery.replace(/\s+/g, ' ');
  const canSearch = normalizedQuery.length >= minimumQueryLength;
  const searchQuery = useQuery({
    enabled: open && canSearch,
    queryFn: ({ signal }) => searchPlaces(request, normalizedQuery, searchProximity, signal),
    queryKey: geocodingQueryKeys.search(normalizedQuery, searchProximity),
    refetchOnWindowFocus: false,
    retry: (failureCount, error) =>
      !(error instanceof ApiClientError && [400, 401, 403, 429].includes(error.options.status)) &&
      failureCount < 1,
    staleTime: 5 * 60_000,
  });
  const items = searchQuery.data?.items ?? [];
  const normalizedActiveIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  const changeOpen = (nextOpen: boolean): void => {
    setOpen(nextOpen);
    if (nextOpen) {
      setSearchProximity(proximity);
      return;
    }
    setQuery('');
    setActiveIndex(0);
    setSearchProximity(null);
  };

  const choose = (item: GeocodingSearchItem): void => {
    onSelect(item);
    changeOpen(false);
  };

  const retrySearch = async (): Promise<void> => {
    if (retryInFlightRef.current) return;
    retryInFlightRef.current = true;
    try {
      await searchQuery.refetch({ cancelRefetch: false });
    } finally {
      retryInFlightRef.current = false;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      changeOpen(false);
      return;
    }
    if (items.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % items.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + items.length) % items.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = items[normalizedActiveIndex];
      if (item !== undefined) choose(item);
    }
  };

  const status =
    query.trim().length === 0
      ? 'Nhập tên địa điểm hoặc địa chỉ.'
      : query.trim().length < minimumQueryLength
        ? `Nhập ít nhất ${minimumQueryLength} ký tự để tìm kiếm.`
        : searchQuery.isFetching
          ? 'Đang tìm địa điểm...'
          : searchQuery.isError
            ? errorMessage(searchQuery.error)
            : items.length === 0
              ? 'Không tìm thấy địa điểm phù hợp.'
              : `Tìm thấy ${items.length} kết quả.`;

  return (
    <Dialog onOpenChange={changeOpen} open={open}>
      <DialogTrigger asChild>
        <button className={buttonStyles()} disabled={disabled} type="button">
          <Search aria-hidden="true" className="size-4" />
          Tìm địa điểm
        </button>
      </DialogTrigger>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
        size="lg"
      >
        <DialogHeader>
          <DialogTitle>Tìm địa điểm trên bản đồ</DialogTitle>
          <DialogDescription>
            Tìm theo tên hoặc địa chỉ, sau đó xem trước vị trí trước khi thêm vào lộ trình.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-5">
          <div className="relative">
            <label className="sr-only" htmlFor={`${id}-input`}>
              Tìm địa điểm hoặc địa chỉ
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-activedescendant={
                items.length === 0 ? undefined : `${id}-option-${normalizedActiveIndex}`
              }
              aria-autocomplete="list"
              aria-controls={listId}
              aria-describedby={statusId}
              aria-expanded={items.length > 0}
              autoComplete="off"
              className="pl-10"
              id={`${id}-input`}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ví dụ: Bãi Sau, Vũng Tàu"
              ref={inputRef}
              role="combobox"
              value={query}
            />
          </div>
          <p
            aria-live="polite"
            className={cn(
              'flex min-h-5 items-start gap-2 text-sm text-muted-foreground',
              searchQuery.isError && 'text-destructive',
            )}
            id={statusId}
            role={searchQuery.isError ? 'alert' : 'status'}
          >
            {searchQuery.isFetching ? (
              <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin" />
            ) : searchQuery.isError ? (
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            ) : null}
            <span>{status}</span>
          </p>
          {searchQuery.isError ? (
            <button
              className={buttonStyles()}
              disabled={searchQuery.isFetching}
              onClick={() => void retrySearch()}
              type="button"
            >
              {searchQuery.isFetching ? 'Đang thử lại...' : 'Thử lại'}
            </button>
          ) : null}
          <ul
            className="max-h-[min(22rem,45vh)] space-y-2 overflow-y-auto overscroll-contain"
            id={listId}
            role="listbox"
          >
            {items.map((item, index) => {
              const context = resultContext(item);
              const active = index === normalizedActiveIndex;
              return (
                <li
                  aria-selected={active}
                  className={cn(
                    'motion-control min-h-12 cursor-pointer border p-3 focus-visible:outline-none',
                    active && 'border-primary bg-accent',
                  )}
                  id={`${id}-option-${index}`}
                  key={item.id}
                  onClick={() => choose(item)}
                  onMouseEnter={() => setActiveIndex(index)}
                  role="option"
                >
                  <span className="flex items-start gap-3">
                    <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block font-medium">{item.name}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">
                        {context.length > 0 ? context : item.displayName}
                      </span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          {searchQuery.data === undefined ? null : (
            <p className="text-xs text-muted-foreground">
              Dữ liệu:{' '}
              {searchQuery.data.attributions.map((attribution, index) => (
                <span key={attribution.url}>
                  {index === 0 ? '' : ' · '}
                  <a
                    className="underline underline-offset-2"
                    href={attribution.url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {attribution.label}
                  </a>
                </span>
              ))}
            </p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
