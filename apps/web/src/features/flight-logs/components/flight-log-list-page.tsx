'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CircleAlert,
  ClipboardPlus,
  FileUp,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cloneElement, isValidElement, useId, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import {
  createManualFlightLog,
  flightLogQueryKeys,
  getFlightLogCsvSchema,
  getFlightLogs,
  uploadFlightLogCsv,
} from '../api/flight-log-api';
import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import {
  flightLogProcessingStatuses,
  flightLogQualityStatuses,
  flightLogSourceTypes,
  type FlightLog,
  type FlightLogListFilter,
  type FlightLogProcessingStatus,
  type FlightLogQualityStatus,
  type FlightLogSourceType,
  type FlightLogScanStatus,
} from '../types';
import { getFlightPlans } from '@web/features/flight-plans/api/flight-plan-api';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';
import { cn } from '@web/lib/utils';
import { ValidationSummary } from '@web/components/shared/accessibility';

const inputClassName =
  'h-11 w-full rounded-md border bg-background px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClassName =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

const manualSchema = z.object({
  actualBatteryEndPercent: z.string(),
  actualBatteryStartPercent: z.string(),
  actualDistanceMeters: z.string(),
  analysisId: z.string(),
  endedAt: z.string(),
  flightPlanId: z.string().min(1, 'Choose a Flight Plan.'),
  notes: z.string().max(4_000, 'Notes must not exceed 4,000 characters.'),
  startedAt: z.string().min(1, 'Enter the actual flight start time.'),
  title: z
    .string()
    .trim()
    .min(1, 'Enter a title.')
    .max(160, 'Title must not exceed 160 characters.'),
});
type ManualFormValues = z.infer<typeof manualSchema>;

const qualityLabels: Record<FlightLogQualityStatus, string> = {
  CONFIRMED: 'Confirmed',
  INCOMPLETE: 'Incomplete',
  INVALID: 'Invalid',
};
const sourceLabels: Record<FlightLogSourceType, string> = {
  CSV_UPLOAD: 'CSV upload',
  MANUAL: 'Manual',
};
const processingLabels: Record<FlightLogProcessingStatus, string> = {
  COMPLETED: 'Completed',
  ENQUEUE_FAILED: 'Queue retry needed',
  FAILED: 'Failed',
  PROCESSING: 'Processing',
  QUEUED: 'Queued',
  VALIDATED: 'Validated',
};
const scanLabels: Record<FlightLogScanStatus, string> = {
  CLEAN: 'Clean',
  INFECTED: 'Rejected',
  LEGACY_TRUSTED: 'Legacy trusted',
  QUARANTINED: 'Quarantined',
  SCANNING: 'Scanning',
  SCAN_FAILED: 'Scan unavailable',
  SCAN_QUEUED: 'Scan queued',
};

function formatDate(value: string | null): string {
  if (value === null) return 'Unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function formatActual(value: string | null, suffix: string): string {
  return value === null ? 'Not processed' : `${value} ${suffix}`;
}

function StatusBadge({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="inline-flex rounded-md border bg-muted px-2 py-1 text-xs font-medium">
      {children}
    </span>
  );
}

function FlightLogRow({ log }: Readonly<{ log: FlightLog }>) {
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
          <StatusBadge>Quality: {qualityLabels[log.quality.status]}</StatusBadge>
          <StatusBadge>Source: {sourceLabels[log.sourceType]}</StatusBadge>
          <StatusBadge>
            Processing:{' '}
            {log.processing === null ? 'Not required' : processingLabels[log.processing.status]}
          </StatusBadge>
          {log.securityScan === null ? null : (
            <StatusBadge>Security: {scanLabels[log.securityScan.status]}</StatusBadge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Flight Plan: {log.flightPlan.name} | Flight: {formatDate(log.actual.startedAt)}
        </p>
        <dl className="grid gap-x-5 gap-y-1 text-sm text-muted-foreground sm:grid-cols-3">
          <div>
            <dt className="sr-only">Actual duration</dt>
            <dd>Duration: {formatActual(log.actual.durationSeconds, 'seconds')}</dd>
          </div>
          <div>
            <dt className="sr-only">Actual distance</dt>
            <dd>Distance: {formatActual(log.actual.distanceMeters, 'm')}</dd>
          </div>
          <div>
            <dt className="sr-only">Battery consumed</dt>
            <dd>Battery: {formatActual(log.actual.batteryConsumedPercent, 'percentage points')}</dd>
          </div>
        </dl>
      </div>
      <div className="text-sm text-muted-foreground sm:text-right">
        <p>
          {log.predictionAvailable ? 'Prediction snapshot available' : 'Prediction unavailable'}
        </p>
        <p className="mt-1">Updated {formatDate(log.updatedAt)}</p>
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
        <StatusBadge>{qualityLabels[log.quality.status]}</StatusBadge>
      </td>
      <td className="p-3">{sourceLabels[log.sourceType]}</td>
      <td className="p-3">
        {log.processing === null ? 'Not required' : processingLabels[log.processing.status]}
      </td>
      <td className="p-3">
        {log.securityScan === null ? 'Not required' : scanLabels[log.securityScan.status]}
      </td>
      <td className="p-3">{formatDate(log.actual.startedAt)}</td>
      <td className="p-3 text-right">
        <Link className={secondaryButtonClassName} href={`/flight-logs/${log.id}`}>
          View details
        </Link>
      </td>
    </tr>
  );
}

function FormError({ message }: Readonly<{ message: string }>) {
  return (
    <p className="mt-3 flex gap-2 text-sm text-destructive" role="alert">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

function ManualLogForm({ onClose }: Readonly<{ onClose(): void }>) {
  const { request } = useAuth();
  const router = useRouter();
  const plansQuery = useQuery({
    queryKey: ['flight-logs', 'form-plans'],
    queryFn: () => getFlightPlans(request, { page: 1, pageSize: 100 }),
  });
  const form = useForm<ManualFormValues>({
    defaultValues: {
      actualBatteryEndPercent: '',
      actualBatteryStartPercent: '',
      actualDistanceMeters: '',
      analysisId: '',
      endedAt: '',
      flightPlanId: '',
      notes: '',
      startedAt: '',
      title: '',
    },
    resolver: zodResolver(manualSchema),
  });
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const mutation = useMutation({
    mutationFn: (values: ManualFormValues) =>
      createManualFlightLog(request, {
        ...(optionalNumber(values.actualBatteryEndPercent, 'battery end') === undefined
          ? {}
          : {
              actualBatteryEndPercent: optionalNumber(
                values.actualBatteryEndPercent,
                'battery end',
              ),
            }),
        ...(optionalNumber(values.actualBatteryStartPercent, 'battery start') === undefined
          ? {}
          : {
              actualBatteryStartPercent: optionalNumber(
                values.actualBatteryStartPercent,
                'battery start',
              ),
            }),
        ...(optionalNumber(values.actualDistanceMeters, 'distance') === undefined
          ? {}
          : { actualDistanceMeters: optionalNumber(values.actualDistanceMeters, 'distance') }),
        ...(values.analysisId.trim().length === 0 ? {} : { analysisId: values.analysisId.trim() }),
        ...(values.endedAt.length === 0 ? {} : { endedAt: new Date(values.endedAt).toISOString() }),
        flightPlanId: values.flightPlanId,
        ...(values.notes.trim().length === 0 ? {} : { notes: values.notes.trim() }),
        startedAt: new Date(values.startedAt).toISOString(),
        title: values.title.trim(),
      }),
    onSuccess: (log) => router.push(`/flight-logs/${log.id}`),
  });

  return (
    <section aria-labelledby="manual-log-heading" className="border-y py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="manual-log-heading">
            Add manual Flight Log
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The log remains incomplete until you explicitly confirm it.
          </p>
        </div>
        <button
          className={secondaryButtonClassName}
          disabled={mutation.isPending}
          onClick={onClose}
          type="button"
        >
          Cancel
        </button>
      </div>
      <form
        className="mt-5 grid gap-4 md:grid-cols-2"
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        {form.formState.isSubmitted ? (
          <div className="md:col-span-2">
            <ValidationSummary
              errors={Object.values(form.formState.errors).flatMap((error) =>
                typeof error?.message === 'string' ? [error.message] : [],
              )}
              summaryRef={validationSummaryRef}
            />
          </div>
        ) : null}
        <Field label="Flight Plan" error={form.formState.errors.flightPlanId?.message}>
          <select className={inputClassName} {...form.register('flightPlanId')}>
            <option value="">Choose a Flight Plan</option>
            {(plansQuery.data?.items ?? []).map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title" error={form.formState.errors.title?.message}>
          <input className={inputClassName} {...form.register('title')} />
        </Field>
        <Field label="Started at" error={form.formState.errors.startedAt?.message}>
          <input className={inputClassName} type="datetime-local" {...form.register('startedAt')} />
        </Field>
        <Field label="Ended at">
          <input className={inputClassName} type="datetime-local" {...form.register('endedAt')} />
        </Field>
        <Field label="Actual distance (meters)">
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualDistanceMeters')}
          />
        </Field>
        <Field label="Battery start (percent)">
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryStartPercent')}
          />
        </Field>
        <Field label="Battery end (percent)">
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryEndPercent')}
          />
        </Field>
        <Field label="Analysis reference (optional)">
          <input className={inputClassName} inputMode="numeric" {...form.register('analysisId')} />
        </Field>
        <Field className="md:col-span-2" label="Notes">
          <textarea
            className="min-h-24 w-full rounded-md border bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            {...form.register('notes')}
          />
        </Field>
        {mutation.isError ? (
          <div className="md:col-span-2">
            <FormError message={getFlightLogErrorMessage(mutation.error, 'create')} />
          </div>
        ) : null}
        <div className="md:col-span-2">
          <button
            className={primaryButtonClassName}
            disabled={mutation.isPending || plansQuery.isLoading}
            type="submit"
          >
            {mutation.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Plus aria-hidden="true" className="size-4" />
            )}
            {mutation.isPending ? 'Creating...' : 'Create manual log'}
          </button>
        </div>
      </form>
    </section>
  );
}

function CsvUploadForm({ onClose }: Readonly<{ onClose(): void }>) {
  const { request } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [flightPlanId, setFlightPlanId] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [analysisId, setAnalysisId] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const plansQuery = useQuery({
    queryKey: ['flight-logs', 'form-plans'],
    queryFn: () => getFlightPlans(request, { page: 1, pageSize: 100 }),
  });
  const schemaQuery = useQuery({
    queryKey: flightLogQueryKeys.schema,
    queryFn: () => getFlightLogCsvSchema(request),
  });
  const mutation = useMutation({
    mutationFn: () => {
      if (file === null || schemaQuery.data === undefined) throw new Error('CSV_FILE_REQUIRED');
      return uploadFlightLogCsv(request, {
        ...(analysisId.trim().length === 0 ? {} : { analysisId: analysisId.trim() }),
        file,
        flightPlanId,
        ...(notes.trim().length === 0 ? {} : { notes: notes.trim() }),
        schemaVersion: schemaQuery.data.version,
        ...(title.trim().length === 0 ? {} : { title: title.trim() }),
      });
    },
    onSuccess: (result) => router.push(`/flight-logs/${result.flightLogId}`),
  });
  const onFileChange = (selected: File | null) => {
    setLocalError(null);
    if (selected === null) return setFile(null);
    const maxFileBytes = schemaQuery.data?.maxFileBytes;
    if (!selected.name.toLowerCase().endsWith('.csv')) return setLocalError('Choose a .csv file.');
    if (selected.size === 0) return setLocalError('Choose a non-empty CSV file.');
    if (maxFileBytes !== undefined && selected.size > maxFileBytes)
      return setLocalError(`The CSV must be no larger than ${formatFileSize(maxFileBytes)}.`);
    setFile(selected);
  };
  const templateHref = `${process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? ''}/flight-logs/csv-template`;

  return (
    <section aria-labelledby="csv-upload-heading" className="border-y py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="csv-upload-heading">
            Upload Flight Log CSV
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            CSV-derived fields are immutable after processing.
          </p>
        </div>
        <button
          className={secondaryButtonClassName}
          disabled={mutation.isPending}
          onClick={onClose}
          type="button"
        >
          Cancel
        </button>
      </div>
      <form
        className="mt-5 grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          setLocalError(null);
          if (flightPlanId.length === 0) return setLocalError('Choose a Flight Plan.');
          mutation.mutate();
        }}
      >
        <Field label="Flight Plan">
          <select
            className={inputClassName}
            onChange={(event) => setFlightPlanId(event.target.value)}
            value={flightPlanId}
          >
            <option value="">Choose a Flight Plan</option>
            {(plansQuery.data?.items ?? []).map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title (optional)">
          <input
            className={inputClassName}
            onChange={(event) => setTitle(event.target.value)}
            value={title}
          />
        </Field>
        <Field label="Analysis reference (optional)">
          <input
            className={inputClassName}
            inputMode="numeric"
            onChange={(event) => setAnalysisId(event.target.value)}
            value={analysisId}
          />
        </Field>
        <Field label="CSV file">
          <input
            accept=".csv,text/csv"
            className="block min-h-11 w-full text-sm"
            onChange={(event) => onFileChange(event.target.files?.item(0) ?? null)}
            type="file"
          />
        </Field>
        <Field className="md:col-span-2" label="Notes">
          <textarea
            className="min-h-24 w-full rounded-md border bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </Field>
        <div className="md:col-span-2 text-sm text-muted-foreground">
          <p>Schema: {schemaQuery.data?.version ?? 'Loading...'}</p>
          <p>Required headers: {schemaQuery.data?.requiredHeaders.join(', ') ?? 'Loading...'}</p>
          <p>
            Maximum file size:{' '}
            {schemaQuery.data === undefined
              ? 'Loading...'
              : formatFileSize(schemaQuery.data.maxFileBytes)}
          </p>
          <a className="mt-2 inline-block text-primary hover:underline" href={templateHref}>
            Download CSV template
          </a>
        </div>
        {localError === null ? null : (
          <div className="md:col-span-2">
            <FormError message={localError} />
          </div>
        )}
        {mutation.isError ? (
          <div className="md:col-span-2">
            <FormError message={getFlightLogErrorMessage(mutation.error, 'upload')} />
          </div>
        ) : null}
        <div className="md:col-span-2">
          <button
            className={primaryButtonClassName}
            disabled={mutation.isPending || schemaQuery.isLoading || file === null}
            type="submit"
          >
            {mutation.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Upload aria-hidden="true" className="size-4" />
            )}
            {mutation.isPending ? 'Uploading...' : 'Upload CSV'}
          </button>
        </div>
      </form>
    </section>
  );
}

function Field({
  children,
  className,
  error,
  label,
}: Readonly<{ children: ReactNode; className?: string; error?: string; label: string }>) {
  const generatedId = useId();
  const fieldId = `flight-log-${generatedId.replaceAll(':', '')}`;
  const errorId = `${fieldId}-error`;
  const control = isValidElement<{
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
    id?: string;
  }>(children)
    ? cloneElement(children, {
        'aria-describedby': error === undefined ? undefined : errorId,
        'aria-invalid': error === undefined ? undefined : true,
        id: fieldId,
      })
    : children;
  return (
    <div className={cn('block', className)}>
      <label className="mb-1 block text-sm font-medium" htmlFor={fieldId}>
        {label}
      </label>
      {control}
      {error === undefined ? null : (
        <span className="mt-1 block text-sm text-destructive" id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}

function optionalNumber(value: string, label: string): number | undefined {
  if (value.trim().length === 0) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a number.`);
  return parsed;
}

function formatFileSize(bytes: number): string {
  return `${(bytes / 1_048_576).toFixed(bytes % 1_048_576 === 0 ? 0 : 1)} MB`;
}

export function FlightLogListPage() {
  const { request, state } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const [qualityStatus, setQualityStatus] = useState<FlightLogQualityStatus | ''>('');
  const [sourceType, setSourceType] = useState<FlightLogSourceType | ''>('');
  const [processingStatus, setProcessingStatus] = useState<FlightLogProcessingStatus | ''>('');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(debouncedSearch, page, setPage);
  const [editor, setEditor] = useState<'manual' | 'upload' | null>(null);
  const filter: FlightLogListFilter = {
    page: queryPage,
    pageSize: 20,
    ...(debouncedSearch.length === 0 ? {} : { search: debouncedSearch }),
    ...(qualityStatus === '' ? {} : { qualityStatus }),
    ...(sourceType === '' ? {} : { sourceType }),
    ...(processingStatus === '' ? {} : { processingStatus }),
  };
  const logsQuery = useQuery({
    queryKey: flightLogQueryKeys.list(filter),
    queryFn: ({ signal }) => getFlightLogs(request, filter, signal),
    enabled: state.status === 'authenticated',
    placeholderData: (previousData) => previousData,
  });
  const hasFilter =
    debouncedSearch.length > 0 ||
    qualityStatus !== '' ||
    sourceType !== '' ||
    processingStatus !== '';
  const totalPages =
    logsQuery.data === undefined
      ? 1
      : Math.max(1, Math.ceil(logsQuery.data.total / logsQuery.data.pageSize));
  const resetToFirstPage = () => {
    setPage(1);
  };

  return (
    <section aria-labelledby="flight-logs-heading" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="flight-logs-heading">
            Flight Logs
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review actual flights against their immutable prediction snapshots.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={secondaryButtonClassName}
            onClick={() => setEditor('manual')}
            type="button"
          >
            <ClipboardPlus aria-hidden="true" className="size-4" />
            Add manual log
          </button>
          <button
            className={primaryButtonClassName}
            onClick={() => setEditor('upload')}
            type="button"
          >
            <FileUp aria-hidden="true" className="size-4" />
            Upload CSV
          </button>
        </div>
      </div>
      {editor === 'manual' ? <ManualLogForm onClose={() => setEditor(null)} /> : null}
      {editor === 'upload' ? <CsvUploadForm onClose={() => setEditor(null)} /> : null}
      <div className="mt-6 grid gap-3 border-y py-4 md:grid-cols-4">
        <label className="relative block md:col-span-2">
          <span className="sr-only">Search Flight Logs</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClassName} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Search Flight Log titles"
            value={searchInput}
          />
        </label>
        <FilterSelect
          label="Quality"
          options={flightLogQualityStatuses}
          value={qualityStatus}
          onChange={(value) => {
            setQualityStatus(value as FlightLogQualityStatus | '');
            resetToFirstPage();
          }}
        />
        <FilterSelect
          label="Source"
          options={flightLogSourceTypes}
          value={sourceType}
          onChange={(value) => {
            setSourceType(value as FlightLogSourceType | '');
            resetToFirstPage();
          }}
        />
        <FilterSelect
          label="Processing"
          options={flightLogProcessingStatuses}
          value={processingStatus}
          onChange={(value) => {
            setProcessingStatus(value as FlightLogProcessingStatus | '');
            resetToFirstPage();
          }}
        />
      </div>
      <div aria-live="polite" className="mt-4">
        {logsQuery.isLoading ? <CollectionSkeleton label="Loading Flight Logs" /> : null}
        {logsQuery.isError ? (
          <div className="border p-5" role="alert">
            <FormError message={getFlightLogErrorMessage(logsQuery.error, 'load')} />
            <button
              className={`${secondaryButtonClassName} mt-4`}
              onClick={() => void logsQuery.refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Retry
            </button>
          </div>
        ) : null}
        {logsQuery.data !== undefined && logsQuery.data.items.length === 0 ? (
          <div className="border border-dashed p-6 text-center">
            <p className="font-medium">
              {hasFilter ? 'No matching Flight Logs' : 'No Flight Logs yet'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasFilter
                ? 'Change the filters to see other Flight Logs.'
                : 'Add a manual log or upload a CSV when a flight is complete.'}
            </p>
          </div>
        ) : null}
        {logsQuery.data !== undefined && logsQuery.data.items.length > 0 ? (
          <>
            <ul className="divide-y border px-5 md:hidden">
              {logsQuery.data.items.map((log) => (
                <li key={log.id}>
                  <FlightLogRow log={log} />
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto border-y md:block">
              <table className="w-full min-w-[64rem] text-left text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="p-3">Flight log</th>
                    <th className="p-3">Quality</th>
                    <th className="p-3">Source</th>
                    <th className="p-3">Processing</th>
                    <th className="p-3">Security scan</th>
                    <th className="p-3">Flight time</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {logsQuery.data.items.map((log) => (
                    <FlightLogTableRow key={log.id} log={log} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
      {logsQuery.data === undefined || totalPages <= 1 ? null : (
        <nav
          aria-label="Flight Log pagination"
          className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row"
        >
          <p className="text-sm text-muted-foreground">
            Page {queryPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              className={secondaryButtonClassName}
              disabled={queryPage === 1}
              onClick={() => setPage((current) => current - 1)}
              type="button"
            >
              Previous
            </button>
            <button
              className={secondaryButtonClassName}
              disabled={queryPage === totalPages}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Next
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}

function FilterSelect({
  label,
  onChange,
  options,
  value,
}: Readonly<{
  label: string;
  onChange(value: string): void;
  options: readonly string[];
  value: string;
}>) {
  return (
    <label>
      <span className="sr-only">Filter by {label}</span>
      <select
        aria-label={`Filter by ${label}`}
        className={inputClassName}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        <option value="">All {label.toLowerCase()}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option.replaceAll('_', ' ')}
          </option>
        ))}
      </select>
    </label>
  );
}
