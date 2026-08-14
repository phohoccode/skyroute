import { LoaderCircle } from 'lucide-react';
import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef } from 'react';

import { cn } from '@web/lib/utils';

export type ButtonVariant =
  'caution' | 'destructive' | 'ghost' | 'link' | 'outline' | 'primary' | 'secondary';
export type ButtonSize = 'default' | 'icon' | 'lg' | 'sm';

const variantClasses: Record<ButtonVariant, string> = {
  caution: 'border-caution-border bg-caution text-caution-foreground hover:bg-caution-hover',
  destructive:
    'border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90',
  ghost: 'border-transparent bg-transparent hover:bg-muted',
  link: 'border-transparent bg-transparent text-primary underline-offset-4 hover:underline',
  outline: 'border-border bg-background hover:bg-muted',
  primary: 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
  secondary: 'border-secondary bg-secondary text-secondary-foreground hover:bg-secondary/80',
};

const sizeClasses: Record<ButtonSize, string> = {
  default: 'min-h-11 min-w-11 px-3',
  icon: 'size-11 p-0',
  lg: 'min-h-12 min-w-12 px-4',
  sm: 'min-h-11 min-w-11 px-3 sm:min-h-10 sm:min-w-10',
};

export function buttonStyles({
  className,
  size = 'default',
  variant = 'outline',
}: Readonly<{ className?: string; size?: ButtonSize; variant?: ButtonVariant }> = {}): string {
  return cn(
    'motion-action inline-flex shrink-0 items-center justify-center gap-2 rounded-none border text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
    sizeClasses[size],
    variantClasses[variant],
    className,
  );
}

type ButtonProps = ComponentPropsWithoutRef<'button'> &
  Readonly<{
    pending?: boolean;
    pendingLabel?: string;
    size?: ButtonSize;
    variant?: ButtonVariant;
  }>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      className,
      disabled = false,
      pending = false,
      pendingLabel = 'Đang xử lý...',
      size = 'default',
      type = 'button',
      variant = 'outline',
      ...props
    },
    ref,
  ) => (
    <button
      aria-busy={pending || undefined}
      className={buttonStyles({ className, size, variant })}
      data-size={size}
      data-variant={variant}
      disabled={disabled || pending}
      ref={ref}
      type={type}
      {...props}
    >
      {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
      {pending ? pendingLabel : children}
    </button>
  ),
);
Button.displayName = 'Button';
