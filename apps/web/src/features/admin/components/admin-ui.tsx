'use client';

import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { cn } from '@web/lib/utils';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import {
  getAdminLifecyclePresentation,
  getEffectiveWindowPresentation,
  getUserStatusPresentation,
} from '@web/features/admin/status/admin-status-presentations';
import { formatUiDateTime } from '@web/lib/date-time';

export const inputClass = fieldControlStyles();
export const buttonClass = buttonStyles();
export const primaryButtonClass = buttonStyles({ variant: 'primary' });
export const cautionButtonClass = buttonStyles({ variant: 'caution' });
export const destructiveButtonClass = buttonStyles({ variant: 'destructive' });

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
  closeLabel,
  description,
  footer,
  intent = 'default',
  pending = false,
  size = 'md',
  title,
}: Readonly<{
  children: ReactNode;
  bodyClassName?: string;
  close(): void;
  closeLabel?: string;
  description: string;
  footer?: ReactNode;
  intent?: 'default' | 'destructive';
  pending?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen-mobile' | 'geometry-editor';
  title: string;
}>) {
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent closeDisabled={pending} closeLabel={closeLabel} intent={intent} size={size}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className={cn('pb-5', bodyClassName)}>{children}</DialogBody>
        {footer === undefined ? null : <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

export function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Chưa thiết lập');
}
