import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef } from 'react';

import { cn } from '@web/lib/utils';

type ControlSize = 'default' | 'sm';

const controlSizeClasses: Record<ControlSize, string> = {
  default: 'h-11',
  sm: 'h-11 sm:h-10',
};

export function fieldControlStyles({
  className,
  size = 'default',
}: Readonly<{ className?: string; size?: ControlSize }> = {}): string {
  return cn(
    'motion-control w-full rounded-none border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-60 read-only:bg-muted/40',
    controlSizeClasses[size],
    className,
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  ComponentPropsWithoutRef<'input'> & Readonly<{ controlSize?: ControlSize }>
>(({ className, controlSize = 'default', ...props }, ref) => (
  <input className={fieldControlStyles({ className, size: controlSize })} ref={ref} {...props} />
));
Input.displayName = 'Input';

export const Select = forwardRef<
  HTMLSelectElement,
  ComponentPropsWithoutRef<'select'> & Readonly<{ controlSize?: ControlSize }>
>(({ className, controlSize = 'default', ...props }, ref) => (
  <select className={fieldControlStyles({ className, size: controlSize })} ref={ref} {...props} />
));
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, ComponentPropsWithoutRef<'textarea'>>(
  ({ className, ...props }, ref) => (
    <textarea
      className={fieldControlStyles({ className: cn('min-h-24 h-auto py-2.5', className) })}
      ref={ref}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';
