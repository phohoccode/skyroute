'use client';

import { AlertCircle, FileCheck2, FileUp, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { buttonStyles } from '@web/components/ui/button';
import { cn } from '@web/lib/utils';

export type AcceptedFileTypes = Readonly<Record<string, readonly string[]>>;

export type FileDropzoneStatus = Readonly<{
  kind: 'completed' | 'uploading' | 'validating';
  label: string;
  progress?: number;
}>;

export type FileValidationResult =
  | Readonly<{ valid: true }>
  | Readonly<{
      valid: false;
      code: 'EMPTY' | 'TOO_LARGE' | 'TOO_MANY' | 'WRONG_TYPE';
      message: string;
    }>;

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function normalizedExtensions(accept: AcceptedFileTypes): string[] {
  return unique(
    Object.values(accept)
      .flat()
      .map((extension) => extension.trim().toLowerCase())
      .filter((extension) => extension.startsWith('.') && extension.length > 1),
  );
}

function acceptedMimeTypes(accept: AcceptedFileTypes): string[] {
  return Object.keys(accept)
    .map((mimeType) => mimeType.trim().toLowerCase())
    .filter((mimeType) => mimeType.length > 0);
}

function inputAccept(accept: AcceptedFileTypes): string {
  return unique([...acceptedMimeTypes(accept), ...normalizedExtensions(accept)]).join(',');
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(bytes % 1_024 === 0 ? 0 : 1)} KB`;
  return `${(bytes / 1_048_576).toFixed(bytes % 1_048_576 === 0 ? 0 : 1)} MB`;
}

function hasAcceptedExtension(fileName: string, extensions: readonly string[]): boolean {
  const normalizedName = fileName.trim().toLowerCase();
  return extensions.some((extension) => normalizedName.endsWith(extension));
}

export function validateFileSelection(
  files: readonly File[],
  options: Readonly<{
    accept: AcceptedFileTypes;
    acceptedFileLabel: string;
    maxFiles: number;
    maxSizeBytes?: number;
  }>,
): FileValidationResult {
  if (files.length > options.maxFiles) {
    return {
      valid: false,
      code: 'TOO_MANY',
      message:
        options.maxFiles === 1
          ? 'Mỗi lần chỉ có thể chọn một tệp.'
          : `Mỗi lần chỉ có thể chọn tối đa ${options.maxFiles} tệp.`,
    };
  }

  const extensions = normalizedExtensions(options.accept);
  const mimeTypes = acceptedMimeTypes(options.accept);
  for (const file of files) {
    if (file.size === 0)
      return { valid: false, code: 'EMPTY', message: `Tệp ${file.name} không có dữ liệu.` };
    if (options.maxSizeBytes !== undefined && file.size > options.maxSizeBytes) {
      return {
        valid: false,
        code: 'TOO_LARGE',
        message: `Tệp vượt quá giới hạn ${formatFileSize(options.maxSizeBytes)}.`,
      };
    }

    const extensionMatches = extensions.length === 0 || hasAcceptedExtension(file.name, extensions);
    const normalizedMimeType = file.type.trim().toLowerCase();
    const mimeMatches = normalizedMimeType.length === 0 || mimeTypes.includes(normalizedMimeType);
    if (!extensionMatches || !mimeMatches) {
      return {
        valid: false,
        code: 'WRONG_TYPE',
        message: `Tệp này không đúng định dạng. Hãy chọn tệp ${options.acceptedFileLabel}.`,
      };
    }
  }

  return { valid: true };
}

function FilePicker({
  accept,
  describedBy,
  disabled,
  invalid,
  inputId,
  label,
  multiple,
  onFiles,
}: Readonly<{
  accept: string;
  describedBy: string;
  disabled: boolean;
  invalid: boolean;
  inputId: string;
  label: string;
  multiple: boolean;
  onFiles(files: readonly File[]): void;
}>) {
  return (
    <label
      className={cn(
        buttonStyles({ variant: 'outline' }),
        'relative w-full sm:w-auto',
        'has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
      htmlFor={inputId}
    >
      <input
        accept={accept}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        disabled={disabled}
        id={inputId}
        multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length > 0) onFiles(files);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.currentTarget.click();
        }}
        type="file"
      />
      {label === 'Thay tệp' ? (
        <RefreshCw aria-hidden="true" className="size-4" />
      ) : (
        <FileUp aria-hidden="true" className="size-4" />
      )}
      <span>{label}</span>
    </label>
  );
}

export function FileDropzone({
  accept,
  acceptedFileLabel,
  className,
  disabled = false,
  error,
  files,
  id,
  maxFiles = 1,
  maxSizeBytes,
  onFilesSelected,
  onRemoveFile,
  selectedStatusLabel = 'Đã chọn',
  status,
}: Readonly<{
  accept: AcceptedFileTypes;
  acceptedFileLabel: string;
  className?: string;
  disabled?: boolean;
  error?: string | null;
  files: readonly File[];
  id?: string;
  maxFiles?: number;
  maxSizeBytes?: number;
  onFilesSelected(files: readonly File[]): void;
  onRemoveFile?(index: number): void;
  selectedStatusLabel?: string;
  status?: FileDropzoneStatus;
}>) {
  const generatedId = useId().replaceAll(':', '');
  const inputId = id ?? `file-dropzone-${generatedId}`;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const statusId = `${inputId}-status`;
  const dragDepth = useRef(0);
  const [dragState, setDragState] = useState<'idle' | 'invalid' | 'valid'>('idle');
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const blocked = disabled || status?.kind === 'uploading' || status?.kind === 'validating';
  const extensions = normalizedExtensions(accept);
  const helperText = `Chỉ hỗ trợ file ${extensions.join(', ')}${maxSizeBytes === undefined ? '' : ` - Tối đa ${formatFileSize(maxSizeBytes)}`}`;
  const visibleError = selectionError ?? error ?? null;
  const describedBy = [helperId, visibleError ? errorId : null, status ? statusId : null]
    .filter((value): value is string => value !== null)
    .join(' ');
  const pickerLabel = files.length === 0 ? `Chọn tệp ${acceptedFileLabel}` : 'Thay tệp';

  const processFiles = (nextFiles: readonly File[]) => {
    const validation = validateFileSelection(nextFiles, {
      accept,
      acceptedFileLabel,
      maxFiles,
      ...(maxSizeBytes === undefined ? {} : { maxSizeBytes }),
    });
    if (!validation.valid) {
      setSelectionError(validation.message);
      return;
    }
    setSelectionError(null);
    onFilesSelected(nextFiles);
  };

  const hasFiles = files.length > 0;
  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (blocked || !event.dataTransfer.types.includes('Files')) return;
    dragDepth.current += 1;
    const allowedMimeTypes = acceptedMimeTypes(accept);
    const itemTypes = Array.from(event.dataTransfer.items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.type.toLowerCase())
      .filter((type) => type.length > 0);
    setDragState(
      itemTypes.length > 0 && itemTypes.some((type) => !allowedMimeTypes.includes(type))
        ? 'invalid'
        : 'valid',
    );
  };

  return (
    <div
      aria-busy={status?.kind === 'uploading' || status?.kind === 'validating' || undefined}
      className={cn(
        'motion-control min-w-0 border border-dashed bg-muted/40 p-5 sm:p-6',
        dragState === 'valid' && 'border-primary bg-accent/60',
        dragState === 'invalid' && 'border-destructive bg-destructive/5',
        visibleError && 'border-destructive',
        blocked && 'opacity-60',
        className,
      )}
      data-drag-state={dragState}
      data-testid="file-dropzone"
      onDragEnter={handleDragEnter}
      onDragLeave={(event) => {
        event.preventDefault();
        if (blocked) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragState('idle');
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!blocked) event.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragState('idle');
        if (!blocked) processFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {hasFiles ? (
        <section aria-label="Tệp đã chọn" className="space-y-4">
          <ul className="space-y-3">
            {files.map((file, index) => (
              <li
                className="flex min-w-0 items-start gap-3"
                key={`${file.name}-${file.size}-${index}`}
              >
                <FileCheck2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="break-all text-sm font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{formatFileSize(file.size)}</p>
                  <p className="mt-1 text-sm">{selectedStatusLabel}</p>
                </div>
                {onRemoveFile === undefined ? null : (
                  <button
                    aria-label={`Xóa ${file.name}`}
                    className={buttonStyles({ size: 'icon', variant: 'outline' })}
                    disabled={blocked}
                    onClick={() => {
                      setSelectionError(null);
                      onRemoveFile(index);
                    }}
                    title={`Xóa ${file.name}`}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <FilePicker
              accept={inputAccept(accept)}
              describedBy={describedBy}
              disabled={blocked}
              invalid={visibleError !== null}
              inputId={inputId}
              label={pickerLabel}
              multiple={maxFiles > 1}
              onFiles={processFiles}
            />
          </div>
        </section>
      ) : (
        <div className="flex min-h-44 flex-col items-center justify-center text-center">
          {status?.kind === 'validating' || status?.kind === 'uploading' ? (
            <LoaderCircle aria-hidden="true" className="size-8 animate-spin text-primary" />
          ) : (
            <FileUp aria-hidden="true" className="size-8 text-muted-foreground" />
          )}
          <p className="mt-4 font-medium">
            {dragState === 'valid'
              ? 'Thả tệp tại đây'
              : dragState === 'invalid'
                ? `Hãy chọn đúng tệp ${acceptedFileLabel}`
                : `Kéo và thả ${maxFiles > 1 ? 'các tệp' : 'tệp'} ${acceptedFileLabel} vào đây`}
          </p>
          <p className="my-2 text-sm text-muted-foreground">hoặc</p>
          <FilePicker
            accept={inputAccept(accept)}
            describedBy={describedBy}
            disabled={blocked}
            invalid={visibleError !== null}
            inputId={inputId}
            label={pickerLabel}
            multiple={maxFiles > 1}
            onFiles={processFiles}
          />
        </div>
      )}

      <p className="mt-4 text-center text-sm text-muted-foreground" id={helperId}>
        {helperText}
      </p>
      {status ? (
        <div aria-live="polite" className="mt-3 text-sm" id={statusId} role="status">
          <p>{status.label}</p>
          {status.kind === 'uploading' && status.progress !== undefined ? (
            <progress
              aria-label={status.label}
              className="mt-2 h-2 w-full accent-primary"
              max={100}
              value={status.progress}
            />
          ) : null}
        </div>
      ) : null}
      {visibleError ? (
        <p
          className="motion-feedback-enter mt-3 flex items-start gap-2 text-sm text-destructive"
          id={errorId}
          role="alert"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{visibleError}</span>
        </p>
      ) : null}
    </div>
  );
}
