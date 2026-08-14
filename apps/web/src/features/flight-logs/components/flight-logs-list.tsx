import { Eye, RefreshCw, Search } from 'lucide-react';
import Link from 'next/link';

import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { FormLevelError } from '@web/components/shared/form-validation';
import { StatusBadge } from '@web/components/status/status-badge';
import { notApplicableStatusPresentation } from '@web/components/status/status-presentation';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { formatUiDateTime, formatUiDurationSeconds } from '@web/lib/date-time';
import { cn } from '@web/lib/utils';

import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import {
  getFlightLogProcessingPresentation,
  getFlightLogQualityPresentation,
  getFlightLogScanPresentation,
  getFlightLogSourcePresentation,
} from '../status-presentations';
import type { FlightLog, FlightLogListResponse } from '../types';

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();

function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Không khả dụng');
}

function formatActual(value: string | null, suffix: string): string {
  return value === null ? 'Chưa xử lý' : `${value} ${suffix}`;
}

function FlightLogCard({ log }: Readonly<{ log: FlightLog }>) {
  return (
    <article className="grid gap-4 border-b py-5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            className="font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            href={`/flight-logs/${log.id}`}
          >
            {log.title}
          </Link>
          <StatusBadge
            prefix="Chất lượng"
            presentation={getFlightLogQualityPresentation(log.quality.status)}
          />
          <StatusBadge
            prefix="Nguồn"
            presentation={getFlightLogSourcePresentation(log.sourceType)}
          />
          <StatusBadge
            prefix="Xử lý"
            presentation={
              log.processing === null
                ? notApplicableStatusPresentation
                : getFlightLogProcessingPresentation(log.processing.status)
            }
          />
          {log.securityScan === null ? null : (
            <StatusBadge
              prefix="Bảo mật"
              presentation={getFlightLogScanPresentation(
                log.securityScan.status,
                log.securityScan.assurance,
              )}
            />
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Kế hoạch bay: {log.flightPlan.name} | Chuyến bay: {formatDate(log.actual.startedAt)}
        </p>
        <dl className="grid gap-x-5 gap-y-1 text-sm text-muted-foreground sm:grid-cols-3">
          <div>
            <dt className="sr-only">Thời lượng thực tế</dt>
            <dd>Thời lượng: {formatUiDurationSeconds(log.actual.durationSeconds, 'Chưa xử lý')}</dd>
          </div>
          <div>
            <dt className="sr-only">Quãng đường thực tế</dt>
            <dd>Quãng đường: {formatActual(log.actual.distanceMeters, 'm')}</dd>
          </div>
          <div>
            <dt className="sr-only">Pin đã tiêu thụ</dt>
            <dd>Pin: {formatActual(log.actual.batteryConsumedPercent, 'điểm phần trăm')}</dd>
          </div>
        </dl>
      </div>
      <div className="text-sm text-muted-foreground sm:text-right">
        <p>{log.predictionAvailable ? 'Có dữ liệu dự đoán' : 'Không có dự đoán'}</p>
        <p className="mt-1">Đã cập nhật {formatDate(log.updatedAt)}</p>
      </div>
    </article>
  );
}

function FlightLogTableRow({ log }: Readonly<{ log: FlightLog }>) {
  return (
    <tr className="border-b align-top">
      <td className="p-3">
        <Link className="font-semibold hover:underline" href={`/flight-logs/${log.id}`}>
          {log.title}
        </Link>
        <p className="mt-1 text-muted-foreground">{log.flightPlan.name}</p>
      </td>
      <td className="p-3">
        <StatusBadge presentation={getFlightLogQualityPresentation(log.quality.status)} />
      </td>
      <td className="p-3">
        <StatusBadge presentation={getFlightLogSourcePresentation(log.sourceType)} />
      </td>
      <td className="p-3">
        <StatusBadge
          presentation={
            log.processing === null
              ? notApplicableStatusPresentation
              : getFlightLogProcessingPresentation(log.processing.status)
          }
        />
      </td>
      <td className="p-3">
        <StatusBadge
          presentation={
            log.securityScan === null
              ? notApplicableStatusPresentation
              : getFlightLogScanPresentation(log.securityScan.status, log.securityScan.assurance)
          }
        />
      </td>
      <td className="p-3">{formatDate(log.actual.startedAt)}</td>
      <td className="p-3 text-right">
        <Link
          className={cn(buttonStyles({ variant: 'outline' }), 'whitespace-nowrap')}
          href={`/flight-logs/${log.id}`}
        >
          <Eye aria-hidden="true" className="size-4" />
          Xem chi tiết
        </Link>
      </td>
    </tr>
  );
}

export function FlightLogsList({
  data,
  error,
  hasFilter,
  isError,
  isFetching,
  isLoading,
  onRetry,
}: Readonly<{
  data: FlightLogListResponse | undefined;
  error: unknown;
  hasFilter: boolean;
  isError: boolean;
  isFetching: boolean;
  isLoading: boolean;
  onRetry(): void;
}>) {
  return (
    <div
      aria-busy={isFetching}
      aria-live="polite"
      className="motion-data-region mt-4"
      data-fetching={isFetching && !isLoading}
    >
      {isLoading ? <CollectionSkeleton label="Đang tải nhật ký chuyến bay" /> : null}
      {isError ? (
        <div className="border p-5">
          <FormLevelError>{getFlightLogErrorMessage(error, 'load')}</FormLevelError>
          <button className={`${secondaryButtonClassName} mt-4`} onClick={onRetry} type="button">
            <RefreshCw aria-hidden="true" className="size-4" />
            Thử lại
          </button>
        </div>
      ) : null}
      {data !== undefined && data.items.length === 0 ? (
        <div className="border border-dashed p-6 text-center">
          <p className="font-medium">
            {hasFilter ? 'Không có nhật ký chuyến bay phù hợp' : 'Chưa có nhật ký chuyến bay'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {hasFilter
              ? 'Hãy thay đổi bộ lọc để xem các nhật ký chuyến bay khác.'
              : 'Thêm nhật ký thủ công hoặc tải CSV lên sau khi hoàn thành chuyến bay.'}
          </p>
        </div>
      ) : null}
      {data !== undefined && data.items.length > 0 ? (
        <>
          <ul className="divide-y border px-5 md:hidden">
            {data.items.map((log) => (
              <li key={log.id}>
                <FlightLogCard log={log} />
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto border-y md:block">
            <table className="w-full min-w-[64rem] text-left text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="p-3">Nhật ký chuyến bay</th>
                  <th className="p-3">Chất lượng</th>
                  <th className="p-3">Nguồn</th>
                  <th className="p-3">Đang xử lý</th>
                  <th className="p-3">Quét bảo mật</th>
                  <th className="p-3">Thời gian bay</th>
                  <th className="p-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((log) => (
                  <FlightLogTableRow key={log.id} log={log} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function FlightLogsFilters({
  onProcessingStatusChange,
  onQualityStatusChange,
  onSearchChange,
  onSourceTypeChange,
  processingStatuses,
  processingStatus,
  qualityStatuses,
  qualityStatus,
  search,
  sourceType,
  sourceTypes,
}: Readonly<{
  onProcessingStatusChange(value: string): void;
  onQualityStatusChange(value: string): void;
  onSearchChange(value: string): void;
  onSourceTypeChange(value: string): void;
  processingStatuses: readonly string[];
  processingStatus: string;
  qualityStatuses: readonly string[];
  qualityStatus: string;
  search: string;
  sourceType: string;
  sourceTypes: readonly string[];
}>) {
  return (
    <div className="mt-6 grid gap-3 border-y py-4 md:grid-cols-4">
      <label className="relative block md:col-span-2">
        <span className="sr-only">Tìm nhật ký chuyến bay</span>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
        />
        <input
          className={`${inputClassName} pl-9`}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Tìm theo tiêu đề nhật ký chuyến bay"
          value={search}
        />
      </label>
      <FilterSelect
        getLabel={(option) => getFlightLogQualityPresentation(option).label}
        label="Chất lượng"
        onChange={onQualityStatusChange}
        options={qualityStatuses}
        value={qualityStatus}
      />
      <FilterSelect
        getLabel={(option) => getFlightLogSourcePresentation(option).label}
        label="Nguồn"
        onChange={onSourceTypeChange}
        options={sourceTypes}
        value={sourceType}
      />
      <FilterSelect
        getLabel={(option) => getFlightLogProcessingPresentation(option).label}
        label="Đang xử lý"
        onChange={onProcessingStatusChange}
        options={processingStatuses}
        value={processingStatus}
      />
    </div>
  );
}

function FilterSelect({
  getLabel,
  label,
  onChange,
  options,
  value,
}: Readonly<{
  getLabel(option: string): string;
  label: string;
  onChange(value: string): void;
  options: readonly string[];
  value: string;
}>) {
  return (
    <label>
      <span className="sr-only">Lọc theo {label}</span>
      <select
        aria-label={`Lọc theo ${label}`}
        className={inputClassName}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        <option value="">Tất cả {label.toLowerCase()}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {getLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}
