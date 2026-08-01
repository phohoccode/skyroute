'use client';

import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { cn } from '@web/lib/utils';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import {
  getAdminLifecyclePresentation,
  getEffectiveWindowPresentation,
  getUserStatusPresentation,
} from '@web/features/admin/status/admin-status-presentations';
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
  const presentation =
    status === 'LOCKED' ? getUserStatusPresentation(status) : getAdminLifecyclePresentation(status);
  return <SemanticStatusBadge presentation={presentation} />;
}

export function EffectiveWindowBadge({
  effectiveFrom,
  effectiveUntil,
}: Readonly<{ effectiveFrom: string | null; effectiveUntil: string | null }>) {
  const presentation = getEffectiveWindowPresentation(effectiveFrom, effectiveUntil);
  return presentation === null ? null : <SemanticStatusBadge presentation={presentation} />;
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
        <RefreshCw aria-hidden="true" className="size-4" />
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
  bodyClassName,
  children,
  close,
  description,
  intent = 'default',
  pending = false,
  size = 'md',
  title,
}: Readonly<{
  children: ReactNode;
  bodyClassName?: string;
  close(): void;
  description: string;
  intent?: 'default' | 'destructive';
  pending?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen-mobile' | 'geometry-editor';
  title: string;
}>) {
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent closeDisabled={pending} intent={intent} size={size}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className={cn('pb-5', bodyClassName)}>{children}</DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Chưa thiết lập');
}
