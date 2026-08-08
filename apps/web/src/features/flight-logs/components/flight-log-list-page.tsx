'use client';

import { ClipboardPlus, FileUp } from 'lucide-react';
import { useRef, useState } from 'react';

import { buttonStyles } from '@web/components/ui/button';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';

import { useFlightLogsQuery } from '../hooks/use-flight-log-queries';
import {
  flightLogProcessingStatuses,
  flightLogQualityStatuses,
  flightLogSourceTypes,
  type FlightLogListFilter,
  type FlightLogProcessingStatus,
  type FlightLogQualityStatus,
  type FlightLogSourceType,
} from '../types';
import { FlightLogManualForm } from './flight-log-manual-form';
import { FlightLogUploadForm } from './flight-log-upload-form';
import { FlightLogsFilters, FlightLogsList } from './flight-logs-list';

const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

export function FlightLogListPage({
  initialEditor = null,
}: Readonly<{ initialEditor?: 'manual' | 'upload' | null }>) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const [qualityStatus, setQualityStatus] = useState<FlightLogQualityStatus | ''>('');
  const [sourceType, setSourceType] = useState<FlightLogSourceType | ''>('');
  const [processingStatus, setProcessingStatus] = useState<FlightLogProcessingStatus | ''>('');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(debouncedSearch, page, setPage);
  const [editor, setEditor] = useState<'manual' | 'upload' | null>(initialEditor);
  const manualTriggerRef = useRef<HTMLButtonElement>(null);
  const uploadTriggerRef = useRef<HTMLButtonElement>(null);
  const closeEditor = () => {
    const closedEditor = editor;
    setEditor(null);
    requestAnimationFrame(() => {
      if (closedEditor === 'manual') manualTriggerRef.current?.focus();
      if (closedEditor === 'upload') uploadTriggerRef.current?.focus();
    });
  };
  const filter: FlightLogListFilter = {
    page: queryPage,
    pageSize: 20,
    ...(debouncedSearch.length === 0 ? {} : { search: debouncedSearch }),
    ...(qualityStatus === '' ? {} : { qualityStatus }),
    ...(sourceType === '' ? {} : { sourceType }),
    ...(processingStatus === '' ? {} : { processingStatus }),
  };
  const logsQuery = useFlightLogsQuery(filter);
  const hasFilter =
    debouncedSearch.length > 0 ||
    qualityStatus !== '' ||
    sourceType !== '' ||
    processingStatus !== '';
  const totalPages =
    logsQuery.data === undefined
      ? 1
      : Math.max(1, Math.ceil(logsQuery.data.total / logsQuery.data.pageSize));
  const resetToFirstPage = () => setPage(1);

  return (
    <section aria-labelledby="flight-logs-heading" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="flight-logs-heading">
            Nhật ký chuyến bay
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            So sánh chuyến bay thực tế với kết quả dự đoán đã lưu.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <button
            className={`${secondaryButtonClassName} w-full sm:w-auto`}
            onClick={() => setEditor('manual')}
            ref={manualTriggerRef}
            type="button"
          >
            <ClipboardPlus aria-hidden="true" className="size-4" />
            Thêm nhật ký thủ công
          </button>
          <button
            className={`${primaryButtonClassName} w-full sm:w-auto`}
            onClick={() => setEditor('upload')}
            ref={uploadTriggerRef}
            type="button"
          >
            <FileUp aria-hidden="true" className="size-4" />
            Nhập từ tệp CSV
          </button>
        </div>
      </div>
      {editor === 'manual' ? <FlightLogManualForm onClose={closeEditor} /> : null}
      {editor === 'upload' ? <FlightLogUploadForm onClose={closeEditor} /> : null}
      <FlightLogsFilters
        onProcessingStatusChange={(value) => {
          setProcessingStatus(value as FlightLogProcessingStatus | '');
          resetToFirstPage();
        }}
        onQualityStatusChange={(value) => {
          setQualityStatus(value as FlightLogQualityStatus | '');
          resetToFirstPage();
        }}
        onSearchChange={setSearchInput}
        onSourceTypeChange={(value) => {
          setSourceType(value as FlightLogSourceType | '');
          resetToFirstPage();
        }}
        processingStatuses={flightLogProcessingStatuses}
        processingStatus={processingStatus}
        qualityStatuses={flightLogQualityStatuses}
        qualityStatus={qualityStatus}
        search={searchInput}
        sourceType={sourceType}
        sourceTypes={flightLogSourceTypes}
      />
      <FlightLogsList
        data={logsQuery.data}
        error={logsQuery.error}
        hasFilter={hasFilter}
        isError={logsQuery.isError}
        isFetching={logsQuery.isFetching}
        isLoading={logsQuery.isLoading}
        onRetry={() => void logsQuery.refetch()}
      />
      {logsQuery.data === undefined || totalPages <= 1 ? null : (
        <nav
          aria-label="Phân trang nhật ký chuyến bay"
          className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row"
        >
          <p className="text-sm text-muted-foreground">
            Trang {queryPage} trên {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              className={secondaryButtonClassName}
              disabled={queryPage === 1}
              onClick={() => setPage((current) => current - 1)}
              type="button"
            >
              Trước
            </button>
            <button
              className={secondaryButtonClassName}
              disabled={queryPage === totalPages}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Tiếp theo
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
