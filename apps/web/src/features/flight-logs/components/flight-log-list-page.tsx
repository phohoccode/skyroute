'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CircleAlert,
  ClipboardPlus,
  Download,
  Eye,
  FileUp,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'nextjs-toploader/app';
import { cloneElement, isValidElement, useId, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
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
} from '../types';
import {
  getFlightLogProcessingPresentation,
  getFlightLogQualityPresentation,
  getFlightLogScanPresentation,
  getFlightLogSourcePresentation,
} from '../status-presentations';
import { getFlightPlans } from '@web/features/flight-plans/api/flight-plan-api';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { formatUiDateTime } from '@web/lib/date-time';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';
import { cn } from '@web/lib/utils';
import { ValidationSummary } from '@web/components/shared/accessibility';
import { getStatusLabel } from '@web/content/vi/common';
import { StatusBadge } from '@web/components/status/status-badge';
import { notApplicableStatusPresentation } from '@web/components/status/status-presentation';
import { buttonStyles } from '@web/components/ui/button';
import { FileDropzone, formatFileSize } from '@web/components/ui/file-dropzone';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { FlightLogAnalysisSelector } from './flight-log-analysis-selector';

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });
const csvAcceptedFileTypes = {
  'application/csv': ['.csv'],
  'application/vnd.ms-excel': ['.csv'],
  'text/csv': ['.csv'],
  'text/plain': ['.csv'],
} as const;

const manualSchema = z.object({
  actualBatteryEndPercent: z.string(),
  actualBatteryStartPercent: z.string(),
  actualDistanceMeters: z.string(),
  analysisId: z.string(),
  endedAt: z.string(),
  flightPlanId: z.string().min(1, 'Chọn kế hoạch bay.'),
  notes: z.string().max(4_000, 'Ghi chú không được dài quá 4.000 ký tự.'),
  startedAt: z.string().min(1, 'Nhập thời gian bắt đầu chuyến bay thực tế.'),
  title: z
    .string()
    .trim()
    .min(1, 'Nhập tiêu đề.')
    .max(160, 'Tiêu đề không được dài quá 160 ký tự.'),
});
type ManualFormValues = z.infer<typeof manualSchema>;

function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Không khả dụng');
}

function formatActual(value: string | null, suffix: string): string {
  return value === null ? 'Chưa xử lý' : `${value} ${suffix}`;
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
            <dd>Thời lượng: {formatActual(log.actual.durationSeconds, 'seconds')}</dd>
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

function FormError({ message }: Readonly<{ message: string }>) {
  return (
    <p className="motion-feedback-enter mt-3 flex gap-2 text-sm text-destructive" role="alert">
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
  const selectedPlanId = useWatch({ control: form.control, name: 'flightPlanId' });
  const selectedAnalysisId = useWatch({ control: form.control, name: 'analysisId' });
  const mutation = useMutation({
    mutationFn: (values: ManualFormValues) =>
      createManualFlightLog(request, {
        ...(optionalNumber(values.actualBatteryEndPercent, 'pin lúc kết thúc') === undefined
          ? {}
          : {
              actualBatteryEndPercent: optionalNumber(
                values.actualBatteryEndPercent,
                'pin lúc kết thúc',
              ),
            }),
        ...(optionalNumber(values.actualBatteryStartPercent, 'pin lúc bắt đầu') === undefined
          ? {}
          : {
              actualBatteryStartPercent: optionalNumber(
                values.actualBatteryStartPercent,
                'pin lúc bắt đầu',
              ),
            }),
        ...(optionalNumber(values.actualDistanceMeters, 'distance') === undefined
          ? {}
          : { actualDistanceMeters: optionalNumber(values.actualDistanceMeters, 'distance') }),
        ...(values.analysisId.length === 0 ? {} : { analysisId: values.analysisId }),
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
            Thêm nhật ký chuyến bay thủ công
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Nhật ký vẫn ở trạng thái chưa hoàn chỉnh cho đến khi bạn xác nhận.
          </p>
        </div>
        <button
          className={secondaryButtonClassName}
          disabled={mutation.isPending}
          onClick={onClose}
          type="button"
        >
          Hủy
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
        <Controller
          control={form.control}
          name="flightPlanId"
          render={({ field }) => (
            <Field label="Kế hoạch bay" error={form.formState.errors.flightPlanId?.message}>
              <select
                {...field}
                className={inputClassName}
                onChange={(event) => {
                  field.onChange(event.target.value);
                  form.setValue('analysisId', '', { shouldDirty: true });
                }}
              >
                <option value="">Chọn kế hoạch bay</option>
                {(plansQuery.data?.items ?? []).map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        />
        <FlightLogAnalysisSelector
          disabled={mutation.isPending}
          flightPlanId={selectedPlanId}
          onChange={(value) => {
            form.setValue('analysisId', value, { shouldDirty: true });
          }}
          value={selectedAnalysisId}
        />
        <Field label="Tiêu đề" error={form.formState.errors.title?.message}>
          <input className={inputClassName} {...form.register('title')} />
        </Field>
        <Field label="Bắt đầu lúc" error={form.formState.errors.startedAt?.message}>
          <input className={inputClassName} type="datetime-local" {...form.register('startedAt')} />
        </Field>
        <Field label="Kết thúc lúc">
          <input className={inputClassName} type="datetime-local" {...form.register('endedAt')} />
        </Field>
        <Field label="Quãng đường thực tế (mét)">
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualDistanceMeters')}
          />
        </Field>
        <Field label="Pin lúc bắt đầu (%)">
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryStartPercent')}
          />
        </Field>
        <Field label="Pin lúc kết thúc (%)">
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryEndPercent')}
          />
        </Field>
        <Field className="md:col-span-2" label="Ghi chú">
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
            {mutation.isPending ? 'Đang tạo...' : 'Tạo nhật ký thủ công'}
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
  const [previewReady, setPreviewReady] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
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
  const templateHref = `${process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? ''}/flight-logs/csv-template`;

  return (
    <section aria-labelledby="csv-upload-heading" className="border-y py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="csv-upload-heading">
            Tải lên CSV nhật ký chuyến bay
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Các trường lấy từ CSV sẽ không thể thay đổi sau khi xử lý.
          </p>
        </div>
        <button
          className={secondaryButtonClassName}
          disabled={mutation.isPending}
          onClick={onClose}
          type="button"
        >
          Hủy
        </button>
      </div>
      <form
        className="mt-5 grid gap-4 lg:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          setFileError(null);
          setFormError(null);
          if (flightPlanId.length === 0) return setFormError('Chọn kế hoạch bay.');
          if (file === null) return setFileError('Hãy chọn tệp CSV trước khi tải lên.');
          if (!previewReady) {
            setPreviewReady(true);
            return;
          }
          mutation.mutate();
        }}
      >
        <Field label="Kế hoạch bay">
          <select
            className={inputClassName}
            onChange={(event) => {
              setFlightPlanId(event.target.value);
              setAnalysisId('');
              setPreviewReady(false);
            }}
            value={flightPlanId}
          >
            <option value="">Chọn kế hoạch bay</option>
            {(plansQuery.data?.items ?? []).map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tiêu đề (không bắt buộc)">
          <input
            className={inputClassName}
            onChange={(event) => setTitle(event.target.value)}
            value={title}
          />
        </Field>
        <FlightLogAnalysisSelector
          disabled={mutation.isPending}
          flightPlanId={flightPlanId}
          onChange={(value) => {
            setAnalysisId(value);
            setPreviewReady(false);
          }}
          value={analysisId}
        />
        <div className="md:col-span-3">
          <FileDropzone
            accept={csvAcceptedFileTypes}
            acceptedFileLabel="CSV"
            disabled={schemaQuery.data === undefined}
            error={fileError}
            files={file === null ? [] : [file]}
            maxSizeBytes={schemaQuery.data?.maxFileBytes}
            onFilesSelected={(files) => {
              const selected = files[0];
              if (selected === undefined) return;
              setFileError(null);
              setFile(selected);
              setPreviewReady(false);
              mutation.reset();
            }}
            onRemoveFile={() => {
              setFile(null);
              setFileError(null);
              setPreviewReady(false);
              mutation.reset();
            }}
            selectedStatusLabel="Tệp đã vượt qua kiểm tra định dạng, dung lượng và loại tệp ban đầu."
            status={
              mutation.isPending
                ? { kind: 'uploading', label: 'Đang tải tệp CSV lên...' }
                : undefined
            }
          />
        </div>
        <Field className="md:col-span-3" label="Ghi chú">
          <textarea
            className="min-h-24 w-full rounded-md border bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </Field>
        {previewReady && file !== null ? (
          <section
            aria-labelledby="csv-import-preview-heading"
            className="space-y-3 border-y py-4 lg:col-span-3"
          >
            <h3 className="font-medium" id="csv-import-preview-heading">
              Kiểm tra trước khi tạo nhật ký
            </h3>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Tệp</dt>
                <dd className="font-medium">{file.name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Kích thước</dt>
                <dd className="font-medium">{formatFileSize(file.size)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Kế hoạch bay</dt>
                <dd className="font-medium">
                  {plansQuery.data?.items.find((plan) => plan.id === flightPlanId)?.name ??
                    'Không khả dụng'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Kết quả phân tích</dt>
                <dd className="font-medium">
                  {analysisId.length === 0 ? 'Chưa liên kết' : 'Đã chọn kết quả phù hợp'}
                </dd>
              </div>
            </dl>
            <p className="text-sm text-muted-foreground">
              Sau khi xác nhận, tệp sẽ được lưu trong vùng cách ly, quét bảo mật rồi mới được phân
              tích và chuẩn hóa. Nhật ký không tự động được xác nhận.
            </p>
          </section>
        ) : null}
        <div className="md:col-span-2 text-sm text-muted-foreground">
          <p>Phiên bản mẫu: {schemaQuery.data?.version ?? 'Đang tải...'}</p>
          <p>Cột bắt buộc: {schemaQuery.data?.requiredHeaders.join(', ') ?? 'Đang tải...'}</p>
          <p>
            Kích thước tệp tối đa:{' '}
            {schemaQuery.data === undefined
              ? 'Đang tải...'
              : formatFileSize(schemaQuery.data.maxFileBytes)}
          </p>
          <a className={buttonStyles({ className: 'mt-2', variant: 'link' })} href={templateHref}>
            <Download aria-hidden="true" className="size-4" />
            Tải tệp mẫu CSV
          </a>
        </div>
        {mutation.isError ? (
          <div className="md:col-span-2">
            <FormError message={getFlightLogErrorMessage(mutation.error, 'upload')} />
          </div>
        ) : null}
        {formError ? (
          <div className="md:col-span-2">
            <FormError message={formError} />
          </div>
        ) : null}
        <div className="md:col-span-2">
          <button
            className={`${primaryButtonClassName} w-full sm:w-auto`}
            disabled={mutation.isPending || schemaQuery.isLoading || file === null}
            type="submit"
          >
            {mutation.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Upload aria-hidden="true" className="size-4" />
            )}
            {mutation.isPending
              ? 'Đang tải tệp CSV lên...'
              : previewReady
                ? 'Tạo nhật ký và bắt đầu xử lý'
                : 'Xem lại thông tin nhập'}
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
  if (!Number.isFinite(parsed)) throw new Error(`${label} phải là một số.`);
  return parsed;
}

export function FlightLogListPage({
  initialEditor = null,
}: Readonly<{ initialEditor?: 'manual' | 'upload' | null }>) {
  const { request, state } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const [qualityStatus, setQualityStatus] = useState<FlightLogQualityStatus | ''>('');
  const [sourceType, setSourceType] = useState<FlightLogSourceType | ''>('');
  const [processingStatus, setProcessingStatus] = useState<FlightLogProcessingStatus | ''>('');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(debouncedSearch, page, setPage);
  const [editor, setEditor] = useState<'manual' | 'upload' | null>(initialEditor);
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
            type="button"
          >
            <ClipboardPlus aria-hidden="true" className="size-4" />
            Thêm nhật ký thủ công
          </button>
          <button
            className={`${primaryButtonClassName} w-full sm:w-auto`}
            onClick={() => setEditor('upload')}
            type="button"
          >
            <FileUp aria-hidden="true" className="size-4" />
            Nhập từ tệp CSV
          </button>
        </div>
      </div>
      {editor === 'manual' ? <ManualLogForm onClose={() => setEditor(null)} /> : null}
      {editor === 'upload' ? <CsvUploadForm onClose={() => setEditor(null)} /> : null}
      <div className="mt-6 grid gap-3 border-y py-4 md:grid-cols-4">
        <label className="relative block md:col-span-2">
          <span className="sr-only">Tìm nhật ký chuyến bay</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClassName} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Tìm theo tiêu đề nhật ký chuyến bay"
            value={searchInput}
          />
        </label>
        <FilterSelect
          label="Chất lượng"
          options={flightLogQualityStatuses}
          value={qualityStatus}
          onChange={(value) => {
            setQualityStatus(value as FlightLogQualityStatus | '');
            resetToFirstPage();
          }}
        />
        <FilterSelect
          label="Nguồn"
          options={flightLogSourceTypes}
          value={sourceType}
          onChange={(value) => {
            setSourceType(value as FlightLogSourceType | '');
            resetToFirstPage();
          }}
        />
        <FilterSelect
          label="Đang xử lý"
          options={flightLogProcessingStatuses}
          value={processingStatus}
          onChange={(value) => {
            setProcessingStatus(value as FlightLogProcessingStatus | '');
            resetToFirstPage();
          }}
        />
      </div>
      <div
        aria-busy={logsQuery.isFetching}
        aria-live="polite"
        className="motion-data-region mt-4"
        data-fetching={logsQuery.isFetching && !logsQuery.isLoading}
      >
        {logsQuery.isLoading ? <CollectionSkeleton label="Đang tải nhật ký chuyến bay" /> : null}
        {logsQuery.isError ? (
          <div className="border p-5" role="alert">
            <FormError message={getFlightLogErrorMessage(logsQuery.error, 'load')} />
            <button
              className={`${secondaryButtonClassName} mt-4`}
              onClick={() => void logsQuery.refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Thử lại
            </button>
          </div>
        ) : null}
        {logsQuery.data !== undefined && logsQuery.data.items.length === 0 ? (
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
            {getStatusLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}
