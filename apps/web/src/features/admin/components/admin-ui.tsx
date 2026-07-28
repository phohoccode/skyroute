'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { cn } from '@web/lib/utils';
import { useModalFocus } from '@web/components/shared/accessibility';
import { getStatusLabel } from '@web/content/vi/common';
import { formatUiDateTime } from '@web/lib/date-time';

export const inputClass =
  'motion-control h-11 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';
export const buttonClass =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';
export const primaryButtonClass = cn(
  buttonClass,
  'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
);
export const destructiveButtonClass = cn(
  buttonClass,
  'border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90',
);

export function StatusBadge({ status }: Readonly<{ status: string }>) {
  return (
    <span
      className={cn(
        'motion-status inline-flex rounded px-2 py-1 text-xs font-semibold',
        status === 'ACTIVE' && 'bg-emerald-100 text-emerald-900',
        status === 'DRAFT' && 'bg-amber-100 text-amber-900',
        status === 'PUBLISHED' && 'bg-emerald-100 text-emerald-900',
        status === 'LOCKED' && 'bg-orange-100 text-orange-900',
        status === 'ARCHIVED' && 'bg-muted text-muted-foreground',
      )}
    >
      <span className="sr-only">Trạng thái: </span>
      {getStatusLabel(status)}
    </span>
  );
}

export function EmptyState({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p className="motion-state-enter border-y py-10 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export function ErrorState({ message, retry }: Readonly<{ message: string; retry(): void }>) {
  return (
    <div className="motion-state-enter border-y py-8 text-center" role="alert">
      <p className="text-sm">{message}</p>
      <button className={cn(buttonClass, 'mt-4')} onClick={retry} type="button">
        Thử lại
      </button>
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  setPage,
  total,
}: Readonly<{ page: number; pageSize: number; setPage(page: number): void; total: number }>) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-4 flex flex-col items-center justify-between gap-3 text-sm sm:flex-row">
      <p className="text-center sm:text-left">
        Trang {page} trên {pages} ({total} bản ghi)
      </p>
      <div className="flex w-full gap-2 sm:w-auto">
        <button className={buttonClass} disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Trước
        </button>
        <button className={buttonClass} disabled={page >= pages} onClick={() => setPage(page + 1)}>
          Tiếp theo
        </button>
      </div>
    </div>
  );
}

export function AdminDialog({
  children,
  close,
  title,
}: Readonly<{ children: ReactNode; close(): void; title: string }>) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  useModalFocus(true, dialogRef, closeRef);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [close]);
  return (
    <div
      aria-labelledby="admin-dialog-title"
      aria-modal="true"
      className="fixed inset-0 z-50"
      role="dialog"
    >
      <button
        aria-label="Đóng hộp thoại"
        className="motion-backdrop-enter absolute inset-0 bg-foreground/35"
        onClick={close}
      />
      <section
        className="motion-dialog-enter absolute left-1/2 top-1/2 max-h-[90vh] w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-md border bg-background p-5 shadow-xl"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold" id="admin-dialog-title">
            {title}
          </h2>
          <button
            aria-label="Đóng hộp thoại"
            className={buttonClass}
            onClick={close}
            ref={closeRef}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </section>
    </div>
  );
}

export function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Chưa thiết lập');
}
