'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, LoaderCircle, Upload } from 'lucide-react';
import { useRouter } from 'nextjs-toploader/app';
import { useState } from 'react';

import {
  FormErrorSummary,
  FormField,
  FormLevelError,
  focusFirstInvalidField,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
import { buttonStyles } from '@web/components/ui/button';
import { FileDropzone, formatFileSize } from '@web/components/ui/file-dropzone';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  flightLogQueryKeys,
  getFlightLogCsvSchema,
  uploadFlightLogCsv,
} from '../api/flight-log-api';
import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import {
  csvUploadSchema,
  getUploadFileServerError,
  type CsvUploadField,
} from '../forms/flight-log-form-schema';
import { useFlightLogPlanOptions } from '../hooks/use-flight-log-input-options';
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

export function FlightLogUploadForm({ onClose }: Readonly<{ onClose(): void }>) {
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
  const plansQuery = useFlightLogPlanOptions();
  const schemaQuery = useQuery({
    queryFn: () => getFlightLogCsvSchema(request),
    queryKey: flightLogQueryKeys.schema,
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
    onError: (error) => {
      const message = getUploadFileServerError(error);
      if (message !== null) {
        setFileError(message);
        setFieldErrors((current) => ({ ...current, file: message }));
      }
    },
    onSuccess: (result) => router.push(`/flight-logs/${result.flightLogId}`),
  });
  const templateHref = `${process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? ''}/flight-logs/csv-template`;
  const validationIssues: readonly FormValidationIssue[] = [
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
        {validationIssues.length === 0 ? null : (
          <div className="lg:col-span-3">
            <FormErrorSummary errors={validationIssues} />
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
            <FormLevelError>{getFlightLogErrorMessage(mutation.error, 'upload')}</FormLevelError>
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
