'use client';

import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { getFindingLabel, getFindingMessage } from '@web/content/vi/domain-messages';
import type { AdminSafetyFindingCatalogItem } from '@web/features/admin/api/admin-api';
import { buttonClass, inputClass } from '@web/features/admin/components/admin-ui';
import { getSafetyRuleCategoryLabel } from '@web/features/admin/presentation/admin-code-presentations';
import { cn } from '@web/lib/utils';

const producerLabels: Readonly<Record<AdminSafetyFindingCatalogItem['producer'], string>> = {
  BATTERY_ESTIMATION: 'Ước tính pin',
  RESTRICTED_ZONE: 'Khu vực hạn chế',
  TERRAIN: 'Địa hình',
  WEATHER: 'Thời tiết',
};

type SelectorProps = Readonly<{
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  className?: string;
  error?: boolean;
  id?: string;
  items: readonly AdminSafetyFindingCatalogItem[];
  loading?: boolean;
  onChange(codes: readonly string[]): void;
  retry?(): void;
  selected: readonly string[];
}>;

export function SafetyFindingCodeSelector({
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  className,
  error = false,
  id,
  items,
  loading = false,
  onChange,
  retry,
  selected,
}: SelectorProps) {
  const [search, setSearch] = useState('');
  const [producer, setProducer] = useState<'ALL' | AdminSafetyFindingCatalogItem['producer']>(
    'ALL',
  );
  const available = useMemo(() => items.filter((item) => item.scoringEligible), [items]);
  const catalogCodes = useMemo(() => new Set(available.map((item) => item.code)), [available]);
  const catalogByCode = useMemo(
    () => new Map(available.map((item) => [item.code, item] as const)),
    [available],
  );
  const legacyCodes = selected.filter((code) => !catalogCodes.has(code));
  const normalizedSearch = search.trim().toLocaleLowerCase('vi-VN');
  const visible = available.filter((item) => {
    if (producer !== 'ALL' && item.producer !== producer) return false;
    if (normalizedSearch.length === 0) return true;
    const message = getFindingMessage(item.code, item.code);
    return `${item.code} ${getFindingLabel(item.code)} ${message} ${producerLabels[item.producer]}`
      .toLocaleLowerCase('vi-VN')
      .includes(normalizedSearch);
  });
  const grouped = [
    ...visible.reduce((groups, item) => {
      const current = groups.get(item.producer) ?? [];
      groups.set(item.producer, [...current, item]);
      return groups;
    }, new Map<AdminSafetyFindingCatalogItem['producer'], AdminSafetyFindingCatalogItem[]>()),
  ];
  const toggle = (code: string) => {
    onChange(
      selected.includes(code) ? selected.filter((item) => item !== code) : [...selected, code],
    );
  };

  return (
    <fieldset
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-label="Mã phát hiện"
      className={cn('rounded-md border bg-background p-3', className)}
      id={id}
      tabIndex={-1}
    >
      {selected.length > 0 ? (
        <ul aria-label="Mã phát hiện đã chọn" className="mb-3 flex flex-wrap gap-2">
          {selected.map((code) => (
            <li
              className="inline-flex min-w-0 items-center gap-1 border bg-muted px-2 py-1 text-xs"
              key={code}
            >
              <span className="min-w-0 max-w-64">
                <span className="block truncate font-medium">
                  {catalogByCode.has(code) ? getFindingLabel(code) : `Mã cũ: ${code}`}
                </span>
                {catalogByCode.has(code) ? (
                  <code className="block truncate text-[0.6875rem] text-muted-foreground">
                    {code}
                  </code>
                ) : null}
              </span>
              <button
                aria-label={`Bỏ chọn ${code}`}
                className="shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => toggle(code)}
                type="button"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-3 text-sm text-muted-foreground">Chưa chọn phát hiện nào.</p>
      )}

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <label className="relative block">
          <span className="sr-only">Tìm mã phát hiện</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm theo nội dung hoặc mã"
            type="search"
            value={search}
          />
        </label>
        <label>
          <span className="sr-only">Lọc nguồn phát hiện</span>
          <select
            className={inputClass}
            onChange={(event) =>
              setProducer(event.target.value as 'ALL' | AdminSafetyFindingCatalogItem['producer'])
            }
            value={producer}
          >
            <option value="ALL">Tất cả nguồn</option>
            {Object.entries(producerLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Đang tải danh mục phát hiện...
        </p>
      ) : error ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-destructive">Không thể tải danh mục phát hiện.</p>
          {retry ? (
            <button className={buttonClass} onClick={retry} type="button">
              Thử lại
            </button>
          ) : null}
        </div>
      ) : available.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Hệ thống chưa đăng ký phát hiện nào cho bộ đánh giá này.
        </p>
      ) : visible.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Không tìm thấy mã phát hiện phù hợp.</p>
      ) : (
        <div className="mt-3 max-h-72 space-y-4 overflow-y-auto pr-1">
          {grouped.map(([producer, producerItems]) => (
            <fieldset key={producer}>
              <legend className="text-xs font-semibold uppercase text-muted-foreground">
                {producerLabels[producer]}
              </legend>
              <div className="mt-2 space-y-1">
                {producerItems.map((item) => (
                  <label
                    className="flex cursor-pointer items-start gap-3 rounded-sm px-2 py-2 hover:bg-muted"
                    key={item.code}
                  >
                    <input
                      checked={selected.includes(item.code)}
                      className="mt-1"
                      disabled={item.status === 'DEPRECATED' && !selected.includes(item.code)}
                      onChange={() => toggle(item.code)}
                      type="checkbox"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {getFindingLabel(item.code)}
                      </span>
                      <span className="block text-sm font-normal text-muted-foreground">
                        {getFindingMessage(item.code, item.code)}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {getSafetyRuleCategoryLabel(item.category)} ·{' '}
                        <code className="break-all">{item.code}</code>
                        {item.status === 'DEPRECATED' ? ' · Không còn dùng' : ''}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      {legacyCodes.length > 0 ? (
        <div className="mt-3 border-l-2 border-amber-500 pl-3 text-sm">
          <p className="font-medium">Có mã từ phiên bản cũ</p>
          <p className="text-muted-foreground">
            Các mã này được giữ nguyên để không làm thay đổi bản nháp. Hãy bỏ chọn nếu không còn sử
            dụng: <code>{legacyCodes.join(', ')}</code>.
          </p>
        </div>
      ) : null}
    </fieldset>
  );
}
