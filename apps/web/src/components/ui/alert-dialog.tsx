'use client';

import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { LoaderCircle } from 'lucide-react';
import { forwardRef, useInsertionEffect, useRef } from 'react';
import type { ComponentPropsWithoutRef, ElementRef, ReactNode } from 'react';

import { cn } from '@web/lib/utils';

const buttonClass =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

export const AlertDialog = AlertDialogPrimitive.Root;
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger;
export const AlertDialogPortal = AlertDialogPrimitive.Portal;

export const AlertDialogOverlay = forwardRef<
  ElementRef<typeof AlertDialogPrimitive.Overlay>,
  ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Overlay
    className={cn('ui-dialog-overlay fixed inset-0 z-40 bg-black/45', className)}
    ref={ref}
    {...props}
  />
));
AlertDialogOverlay.displayName = AlertDialogPrimitive.Overlay.displayName;

export const AlertDialogContent = forwardRef<
  ElementRef<typeof AlertDialogPrimitive.Content>,
  ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content> &
    Readonly<{ pending?: boolean; size?: 'sm' | 'md' | 'lg' }>
>(({ children, className, onEscapeKeyDown, pending = false, size = 'md', ...props }, ref) => (
  <AlertDialogPortal>
    <AlertDialogOverlay />
    <AlertDialogPrimitive.Content
      className={cn(
        'ui-dialog-content fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-md border bg-background shadow-xl outline-none',
        size === 'sm' && 'sm:max-w-sm',
        size === 'md' && 'sm:max-w-lg',
        size === 'lg' && 'sm:max-w-2xl',
        className,
      )}
      data-pending={pending ? 'true' : 'false'}
      onEscapeKeyDown={(event) => {
        if (pending) event.preventDefault();
        onEscapeKeyDown?.(event);
      }}
      ref={ref}
      {...props}
    >
      {children}
    </AlertDialogPrimitive.Content>
  </AlertDialogPortal>
));
AlertDialogContent.displayName = AlertDialogPrimitive.Content.displayName;

export const AlertDialogTitle = forwardRef<
  ElementRef<typeof AlertDialogPrimitive.Title>,
  ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Title
    className={cn('text-lg font-semibold leading-6', className)}
    ref={ref}
    {...props}
  />
));
AlertDialogTitle.displayName = AlertDialogPrimitive.Title.displayName;

export const AlertDialogDescription = forwardRef<
  ElementRef<typeof AlertDialogPrimitive.Description>,
  ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Description
    className={cn('mt-2 text-sm leading-6 text-muted-foreground', className)}
    ref={ref}
    {...props}
  />
));
AlertDialogDescription.displayName = AlertDialogPrimitive.Description.displayName;

export const AlertDialogCancel = forwardRef<
  ElementRef<typeof AlertDialogPrimitive.Cancel>,
  ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Cancel className={cn(buttonClass, className)} ref={ref} {...props} />
));
AlertDialogCancel.displayName = AlertDialogPrimitive.Cancel.displayName;

type ConfirmationDialogProps = Readonly<{
  actionDisabled?: boolean;
  actionLabel: string;
  cancelLabel?: string;
  children?: ReactNode;
  description: string;
  intent?: 'default' | 'destructive';
  onConfirm(): void;
  onOpenChange(open: boolean): void;
  open: boolean;
  pending?: boolean;
  pendingLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  title: string;
}>;

export function ConfirmationDialog({
  actionDisabled = false,
  actionLabel,
  cancelLabel = 'Hủy',
  children,
  description,
  intent = 'default',
  onConfirm,
  onOpenChange,
  open,
  pending = false,
  pendingLabel = 'Đang xử lý...',
  size = 'md',
  title,
}: ConfirmationDialogProps) {
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  useInsertionEffect(() => {
    if (!open || !(document.activeElement instanceof HTMLElement)) return;
    restoreFocusRef.current = document.activeElement;
  }, [open]);

  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !pending && onOpenChange(nextOpen)}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = restoreFocusRef.current;
          if (target?.isConnected === true && !target.matches(':disabled, [aria-hidden="true"]')) {
            target.focus({ preventScroll: true });
          }
        }}
        pending={pending}
        size={size}
      >
        <header className="shrink-0 px-5 pb-4 pt-5">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </header>
        {children === undefined || children === null ? null : (
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-1">{children}</div>
        )}
        <footer className="shrink-0 border-t px-5 py-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <button
            className={cn(
              buttonClass,
              intent === 'destructive'
                ? 'border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
            )}
            disabled={pending || actionDisabled}
            onClick={onConfirm}
            type="button"
          >
            {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
            {pending ? pendingLabel : actionLabel}
          </button>
        </footer>
      </AlertDialogContent>
    </AlertDialog>
  );
}
