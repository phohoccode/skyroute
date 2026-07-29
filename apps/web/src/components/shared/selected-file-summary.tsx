'use client';

import { FileCheck2, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@web/lib/utils';

export function formatFileSize(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(bytes % 1_024 === 0 ? 0 : 1)} KB`;
  return `${(bytes / 1_048_576).toFixed(bytes % 1_048_576 === 0 ? 0 : 1)} MB`;
}

export function SelectedFileSummary({
  className,
  file,
  onRemove,
  replaceControl,
  statusLabel = 'Tệp đã vượt qua kiểm tra ban đầu.',
}: Readonly<{
  className?: string;
  file: File;
  onRemove?(): void;
  replaceControl?: ReactNode;
  statusLabel?: string;
}>) {
  return (
    <section
      aria-label="Tệp đã chọn"
      aria-live="polite"
      className={cn('motion-state-enter min-w-0 border-y py-4', className)}
    >
      <div className="flex min-w-0 items-start gap-3">
        <FileCheck2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
        <div className="min-w-0 flex-1">
          <p className="break-all text-sm font-medium" title={file.name}>
            {file.name}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {file.type || 'Không xác định MIME'} · {formatFileSize(file.size)}
          </p>
          <p className="mt-1 text-sm">{statusLabel}</p>
        </div>
      </div>
      {replaceControl === undefined && onRemove === undefined ? null : (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {replaceControl}
          {onRemove === undefined ? null : (
            <button
              className="motion-action inline-flex min-h-11 w-full min-w-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
              onClick={onRemove}
              type="button"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Xóa lựa chọn
            </button>
          )}
        </div>
      )}
    </section>
  );
}
