'use client';

import { FileUp, LoaderCircle, RefreshCw, Upload } from 'lucide-react';
import { useId } from 'react';

import { cn } from '@web/lib/utils';

type FileUploadAction = 'import' | 'replace' | 'upload';
type FileUploadVariant = 'ghost' | 'primary' | 'secondary';

const variantClasses: Record<FileUploadVariant, string> = {
  ghost: 'border-transparent bg-transparent hover:bg-muted',
  primary: 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
  secondary: 'border-input bg-background hover:bg-muted',
};

const actionIcons = {
  import: FileUp,
  replace: RefreshCw,
  upload: Upload,
} as const;

export function FileUploadButton({
  accept,
  action = 'upload',
  className,
  description,
  disabled = false,
  error,
  label,
  onFileSelect,
  pending = false,
  pendingLabel = 'Đang kiểm tra tệp...',
  variant = 'secondary',
}: Readonly<{
  accept: string;
  action?: FileUploadAction;
  className?: string;
  description?: string;
  disabled?: boolean;
  error?: string | null;
  label: string;
  onFileSelect(file: File): void;
  pending?: boolean;
  pendingLabel?: string;
  variant?: FileUploadVariant;
}>) {
  const generatedId = useId().replaceAll(':', '');
  const inputId = `file-upload-${generatedId}`;
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;
  const describedBy = [description ? descriptionId : null, error ? errorId : null]
    .filter((value): value is string => value !== null)
    .join(' ');
  const blocked = disabled || pending;
  const Icon = pending ? LoaderCircle : actionIcons[action];

  return (
    <div className={cn('min-w-0', className)}>
      <label
        className={cn(
          'motion-action relative inline-flex min-h-11 w-full min-w-11 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium sm:w-auto',
          'has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
          blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          variantClasses[variant],
        )}
        htmlFor={inputId}
      >
        <input
          accept={accept}
          aria-describedby={describedBy.length === 0 ? undefined : describedBy}
          aria-invalid={error ? true : undefined}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          disabled={blocked}
          id={inputId}
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (selected !== null && selected !== undefined) onFileSelect(selected);
          }}
          type="file"
        />
        <Icon aria-hidden="true" className={cn('size-4', pending && 'animate-spin')} />
        <span>{pending ? pendingLabel : label}</span>
      </label>
      {description ? (
        <p className="mt-2 text-sm text-muted-foreground" id={descriptionId}>
          {description}
        </p>
      ) : null}
      {error ? (
        <p
          className="motion-state-enter mt-2 flex gap-2 text-sm text-destructive"
          id={errorId}
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
