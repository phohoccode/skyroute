'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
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
import { useRef, useState } from 'react';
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
import {
  flightPlanQueryKeys,
  flightPlanSelectionFilter,
  getFlightPlans,
} from '@web/features/flight-plans/api/flight-plan-api';
import { ApiClientError } from '@web/features/auth/api/api-client';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { formatUiDateTime } from '@web/lib/date-time';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';
import { cn } from '@web/lib/utils';
import {
  FormErrorSummary,
  FormField,
  FormLevelError,
  focusFirstInvalidField,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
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

const optionalDecimal = (label: string, minimum: number, maximum: number, decimalPlaces: number) =>
  z
    .string()
    .trim()
    .refine((value) => value.length === 0 || Number.isFinite(Number(value)), {
      message: `${label} phải là một số.`,
    })
    .refine(
      (value) => value.length === 0 || (Number(value) >= minimum && Number(value) <= maximum),
      { message: `${label} phải nằm trong khoảng ${minimum} đến ${maximum}.` },
    )
    .refine(
      (value) => {
        if (value.length === 0) return true;
        const factor = 10 ** decimalPlaces;
        return Math.abs(Number(value) * factor - Math.round(Number(value) * factor)) < 1e-7;
      },
      { message: `${label} chỉ được có tối đa ${decimalPlaces} chữ số thập phân.` },
    );

const validLocalDateTime = z
  .string()
  .min(1, 'Nhập thời gian bắt đầu chuyến bay thực tế.')
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Nhập ngày giờ hợp lệ.');

const optionalLocalDateTime = z
  .string()
  .refine(
    (value) => value.length === 0 || !Number.isNaN(new Date(value).getTime()),
    'Nhập ngày giờ hợp lệ.',
  );

const manualSchema = z
  .object({
    actualBatteryEndPercent: optionalDecimal('Pin lúc kết thúc', 0, 100, 2),
    actualBatteryStartPercent: optionalDecimal('Pin lúc bắt đầu', 0, 100, 2),
    actualDistanceMeters: optionalDecimal('Quãng đường thực tế', 0, 9_999_999_999.999, 3),
    analysisId: z.string(),
    endedAt: optionalLocalDateTime,
    flightPlanId: z.string().min(1, 'Chọn kế hoạch bay.'),
    notes: z.string().max(4_000, 'Ghi chú không được dài quá 4.000 ký tự.'),
    startedAt: validLocalDateTime,
    title: z
      .string()
      .trim()
      .min(1, 'Nhập tiêu đề.')
      .max(160, 'Tiêu đề không được dài quá 160 ký tự.'),
  })
  .superRefine((value, context) => {
    if (
      value.endedAt.length > 0 &&
      !Number.isNaN(new Date(value.startedAt).getTime()) &&
      new Date(value.endedAt) <= new Date(value.startedAt)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
        path: ['endedAt'],
      });
    }
    if (
      value.actualBatteryStartPercent.length > 0 &&
      value.actualBatteryEndPercent.length > 0 &&
      Number(value.actualBatteryEndPercent) > Number(value.actualBatteryStartPercent)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Pin lúc kết thúc không được cao hơn pin lúc bắt đầu.',
        path: ['actualBatteryEndPercent'],
      });
    }
  });
type ManualFormValues = z.infer<typeof manualSchema>;

const csvUploadSchema = z.object({
  file: z.custom<File>((value) => value instanceof File, 'Hãy chọn tệp CSV trước khi tải lên.'),
  flightPlanId: z.string().trim().min(1, 'Chọn kế hoạch bay.'),
  notes: z.string().trim().max(4_000, 'Ghi chú không được dài quá 4.000 ký tự.'),
  title: z
    .string()
    .trim()
    .max(160, 'Tiêu đề không được dài quá 160 ký tự.')
    .refine((value) => value.length === 0 || value.trim().length > 0, 'Nhập tiêu đề hợp lệ.'),
});

type CsvUploadField = keyof z.infer<typeof csvUploadSchema>;

function getManualServerFieldError(
  error: unknown,
): Readonly<{ field: keyof ManualFormValues; message: string }> | null {
  if (!(error instanceof ApiClientError)) return null;
  if (error.options.code === 'FLIGHT_LOG_INVALID_TIMESTAMP_RANGE') {
    return { field: 'endedAt', message: 'Thời gian kết thúc phải sau thời gian bắt đầu.' };
  }
  if (error.options.code === 'FLIGHT_LOG_INVALID_BATTERY_RANGE') {
    return {
      field: 'actualBatteryEndPercent',
      message: 'Pin lúc kết thúc không được cao hơn pin lúc bắt đầu.',
    };
  }
  return null;
}

function getUploadFileServerError(error: unknown): string | null {
  if (!(error instanceof ApiClientError)) return null;
  const messages: Readonly<Record<string, string>> = {
    FLIGHT_LOG_UPLOAD_FILE_REQUIRED: 'Hãy chọn tệp CSV trước khi tải lên.',
    FLIGHT_LOG_UPLOAD_FILENAME_INVALID: 'Tên tệp không hợp lệ. Hãy đổi tên tệp rồi thử lại.',
    FLIGHT_LOG_UPLOAD_MIME_UNSUPPORTED: 'Tệp này không đúng định dạng. Hãy chọn tệp CSV.',
    FLIGHT_LOG_UPLOAD_TOO_LARGE: 'Tệp CSV vượt quá dung lượng cho phép.',
  };
  return messages[error.options.code] ?? null;
}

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
  return <FormLevelError>{message}</FormLevelError>;
}

function ManualLogForm({ onClose }: Readonly<{ onClose(): void }>) {
  const { request } = useAuth();
  const router = useRouter();
  const plansQuery = useQuery({
    queryKey: flightPlanQueryKeys.list(flightPlanSelectionFilter),
    queryFn: () => getFlightPlans(request, flightPlanSelectionFilter),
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
        ...(optionalNumber(values.actualBatteryEndPercent) === undefined
          ? {}
          : {
              actualBatteryEndPercent: optionalNumber(values.actualBatteryEndPercent),
            }),
        ...(optionalNumber(values.actualBatteryStartPercent) === undefined
          ? {}
          : {
              actualBatteryStartPercent: optionalNumber(values.actualBatteryStartPercent),
            }),
        ...(optionalNumber(values.actualDistanceMeters) === undefined
          ? {}
          : { actualDistanceMeters: optionalNumber(values.actualDistanceMeters) }),
        ...(values.analysisId.length === 0 ? {} : { analysisId: values.analysisId }),
        ...(values.endedAt.length === 0 ? {} : { endedAt: new Date(values.endedAt).toISOString() }),
        flightPlanId: values.flightPlanId,
        ...(values.notes.trim().length === 0 ? {} : { notes: values.notes.trim() }),
        startedAt: new Date(values.startedAt).toISOString(),
        title: values.title.trim(),
      }),
    onSuccess: (log) => router.push(`/flight-logs/${log.id}`),
    onError: (error) => {
      const fieldError = getManualServerFieldError(error);
      if (fieldError !== null) {
        form.setError(
          fieldError.field,
          { message: fieldError.message, type: 'server' },
          { shouldFocus: true },
        );
      }
    },
  });
  const manualValidationIssues: readonly FormValidationIssue[] = [
    ['flightPlanId', 'Kế hoạch bay', 'flight-log-plan'],
    ['title', 'Tiêu đề', 'flight-log-title'],
    ['startedAt', 'Bắt đầu lúc', 'flight-log-started-at'],
    ['endedAt', 'Kết thúc lúc', 'flight-log-ended-at'],
    ['actualDistanceMeters', 'Quãng đường thực tế', 'flight-log-distance'],
    ['actualBatteryStartPercent', 'Pin lúc bắt đầu', 'flight-log-battery-start'],
    ['actualBatteryEndPercent', 'Pin lúc kết thúc', 'flight-log-battery-end'],
    ['notes', 'Ghi chú', 'flight-log-notes'],
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = form.formState.errors[field as keyof ManualFormValues]?.message;
    return typeof message === 'string'
      ? [{ id: `manual-${field}`, itemLabel, message, targetId }]
      : [];
  });
  const mappedMutationFieldError = mutation.isError
    ? getManualServerFieldError(mutation.error)
    : null;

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
        noValidate
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        {form.formState.isSubmitted ? (
          <div className="md:col-span-2">
            <FormErrorSummary errors={manualValidationIssues} summaryRef={validationSummaryRef} />
          </div>
        ) : null}
        <Controller
          control={form.control}
          name="flightPlanId"
          render={({ field }) => (
            <FormField
              id="flight-log-plan"
              label="Kế hoạch bay"
              error={form.formState.errors.flightPlanId?.message}
            >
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
            </FormField>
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
        <FormField
          id="flight-log-title"
          label="Tiêu đề"
          error={form.formState.errors.title?.message}
        >
          <input className={inputClassName} {...form.register('title')} />
        </FormField>
        <FormField
          id="flight-log-started-at"
          label="Bắt đầu lúc"
          error={form.formState.errors.startedAt?.message}
        >
          <input className={inputClassName} type="datetime-local" {...form.register('startedAt')} />
        </FormField>
        <FormField
          id="flight-log-ended-at"
          label="Kết thúc lúc"
          error={form.formState.errors.endedAt?.message}
        >
          <input className={inputClassName} type="datetime-local" {...form.register('endedAt')} />
        </FormField>
        <FormField
          id="flight-log-distance"
          label="Quãng đường thực tế (mét)"
          error={form.formState.errors.actualDistanceMeters?.message}
        >
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualDistanceMeters')}
          />
        </FormField>
        <FormField
          id="flight-log-battery-start"
          label="Pin lúc bắt đầu (%)"
          error={form.formState.errors.actualBatteryStartPercent?.message}
        >
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryStartPercent')}
          />
        </FormField>
        <FormField
          id="flight-log-battery-end"
          label="Pin lúc kết thúc (%)"
          error={form.formState.errors.actualBatteryEndPercent?.message}
        >
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryEndPercent')}
          />
        </FormField>
        <FormField
          className="md:col-span-2"
          id="flight-log-notes"
          label="Ghi chú"
          error={form.formState.errors.notes?.message}
        >
          <textarea
            className={fieldControlStyles({ className: 'h-auto min-h-24 py-2.5' })}
            {...form.register('notes')}
          />
        </FormField>
        {mutation.isError && mappedMutationFieldError === null ? (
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
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CsvUploadField, string>>>({});
  const plansQuery = useQuery({
    queryKey: flightPlanQueryKeys.list(flightPlanSelectionFilter),
    queryFn: () => getFlightPlans(request, flightPlanSelectionFilter),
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
    onError: (error) => {
      const message = getUploadFileServerError(error);
      if (message !== null) {
        setFileError(message);
        setFieldErrors((current) => ({ ...current, file: message }));
      }
    },
  });
  const templateHref = `${process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? ''}/flight-logs/csv-template`;
  const csvValidationIssues: readonly FormValidationIssue[] = [
    ['flightPlanId', 'Kế hoạch bay', 'csv-flight-plan'],
    ['title', 'Tiêu đề', 'csv-title'],
    ['file', 'Tệp CSV', 'csv-file'],
    ['notes', 'Ghi chú', 'csv-notes'],
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = fieldErrors[field as CsvUploadField];
    return message === undefined ? [] : [{ id: `csv-${field}`, itemLabel, message, targetId }];
  });
  const mappedUploadError = mutation.isError ? getUploadFileServerError(mutation.error) : null;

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
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setFileError(null);
          const result = csvUploadSchema.safeParse({ file, flightPlanId, notes, title });
          if (!result.success) {
            const nextErrors: Partial<Record<CsvUploadField, string>> = {};
            for (const issue of result.error.issues) {
              const field = issue.path[0];
              if (typeof field === 'string' && nextErrors[field as CsvUploadField] === undefined) {
                nextErrors[field as CsvUploadField] = issue.message;
              }
            }
            setFieldErrors(nextErrors);
            setFileError(nextErrors.file ?? null);
            const currentForm = event.currentTarget;
            requestAnimationFrame(() => focusFirstInvalidField(currentForm));
            return;
          }
          setFieldErrors({});
          if (!previewReady) {
            setPreviewReady(true);
            return;
          }
          mutation.mutate();
        }}
      >
        {csvValidationIssues.length === 0 ? null : (
          <div className="lg:col-span-3">
            <FormErrorSummary errors={csvValidationIssues} />
          </div>
        )}
        <FormField id="csv-flight-plan" label="Kế hoạch bay" error={fieldErrors.flightPlanId}>
          <select
            className={inputClassName}
            onChange={(event) => {
              setFlightPlanId(event.target.value);
              setFieldErrors((current) => ({ ...current, flightPlanId: undefined }));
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
        </FormField>
        <FormField id="csv-title" label="Tiêu đề (không bắt buộc)" error={fieldErrors.title}>
          <input
            className={inputClassName}
            onChange={(event) => {
              setTitle(event.target.value);
              setFieldErrors((current) => ({ ...current, title: undefined }));
              setPreviewReady(false);
            }}
            value={title}
          />
        </FormField>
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
            id="csv-file"
            maxSizeBytes={schemaQuery.data?.maxFileBytes}
            onFilesSelected={(files) => {
              const selected = files[0];
              if (selected === undefined) return;
              setFileError(null);
              setFieldErrors((current) => ({ ...current, file: undefined }));
              setFile(selected);
              setPreviewReady(false);
              mutation.reset();
            }}
            onRemoveFile={() => {
              setFile(null);
              setFileError(null);
              setFieldErrors((current) => ({ ...current, file: undefined }));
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
        <FormField
          className="md:col-span-3"
          id="csv-notes"
          label="Ghi chú"
          error={fieldErrors.notes}
        >
          <textarea
            className={fieldControlStyles({ className: 'h-auto min-h-24 py-2.5' })}
            onChange={(event) => {
              setNotes(event.target.value);
              setFieldErrors((current) => ({ ...current, notes: undefined }));
              setPreviewReady(false);
            }}
            value={notes}
          />
        </FormField>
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
        {mutation.isError && mappedUploadError === null ? (
          <div className="md:col-span-2">
            <FormError message={getFlightLogErrorMessage(mutation.error, 'upload')} />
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

function optionalNumber(value: string): number | undefined {
  if (value.trim().length === 0) return undefined;
  return Number(value);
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
