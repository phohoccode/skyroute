'use client';

import { AlertCircle, Eye, EyeOff, LoaderCircle, LockKeyhole } from 'lucide-react';
import { forwardRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cn } from '@web/lib/utils';

type AuthTextInputProps = ComponentPropsWithoutRef<'input'> & {
  icon: LucideIcon;
};

export const AuthTextInput = forwardRef<HTMLInputElement, AuthTextInputProps>(
  ({ className, icon: Icon, ...props }, ref) => (
    <div className="relative">
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        className={cn(
          'motion-control h-11 w-full rounded-md border border-input bg-background px-3 pl-10 text-sm outline-none',
          'placeholder:text-muted-foreground/70',
          'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30',
          'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
          className,
        )}
        ref={ref}
        {...props}
      />
    </div>
  ),
);
AuthTextInput.displayName = 'AuthTextInput';

type PasswordInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'>;

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, ...props }, ref) => {
    const [visible, setVisible] = useState(false);

    return (
      <div className="relative">
        <LockKeyhole
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          className={cn(
            'motion-control h-11 w-full rounded-md border border-input bg-background px-10 pr-12 text-sm outline-none',
            'placeholder:text-muted-foreground/70',
            'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30',
            'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
            className,
          )}
          ref={ref}
          type={visible ? 'text' : 'password'}
          {...props}
        />
        <button
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className="motion-action absolute inset-y-0 right-0 grid min-w-11 place-items-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={() => setVisible((current) => !current)}
          onMouseDown={(event) => event.preventDefault()}
          type="button"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="size-4" />
          ) : (
            <Eye aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = 'PasswordInput';

type FieldMessageProps = Readonly<{
  error?: string;
  errorId: string;
  helper?: ReactNode;
  helperId?: string;
}>;

export function FieldMessage({ error, errorId, helper, helperId }: FieldMessageProps) {
  const message = error ?? helper;

  if (message === undefined) {
    return null;
  }

  return (
    <p
      className={cn(
        'motion-feedback-enter text-sm leading-5',
        error === undefined ? 'text-muted-foreground' : 'text-destructive',
      )}
      id={error === undefined ? helperId : errorId}
      role={error === undefined ? undefined : 'alert'}
    >
      {message}
    </p>
  );
}

type FormErrorAlertProps = Readonly<{
  children: ReactNode;
}>;

export function FormErrorAlert({ children }: FormErrorAlertProps) {
  return (
    <p
      className="motion-feedback-enter flex gap-2 rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm leading-5 text-destructive"
      role="alert"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

type SubmitButtonProps = Readonly<{
  disabled?: boolean;
  icon?: LucideIcon;
  idleLabel: string;
  isSubmitting: boolean;
  loadingLabel: string;
}>;

export function SubmitButton({
  disabled = false,
  icon: Icon,
  idleLabel,
  isSubmitting,
  loadingLabel,
}: SubmitButtonProps) {
  return (
    <button
      className="motion-action flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      disabled={disabled || isSubmitting}
      type="submit"
    >
      {isSubmitting ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : Icon === undefined ? null : (
        <Icon aria-hidden="true" className="size-4" />
      )}
      {isSubmitting ? loadingLabel : idleLabel}
    </button>
  );
}
