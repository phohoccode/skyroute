'use client';

import { AlertCircle, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

type PasswordInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'>;

export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        className={`motion-control h-11 w-full rounded-md border bg-background px-3 pr-12 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${className ?? ''}`}
        type={visible ? 'text' : 'password'}
        {...props}
      />
      <button
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        className="motion-action absolute inset-y-0 right-0 grid min-w-11 place-items-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
}

type FormErrorAlertProps = Readonly<{
  children: ReactNode;
}>;

export function FormErrorAlert({ children }: FormErrorAlertProps) {
  return (
    <p className="motion-feedback-enter flex gap-2 text-sm text-destructive" role="alert">
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

type SubmitButtonProps = Readonly<{
  idleLabel: string;
  isSubmitting: boolean;
  loadingLabel: string;
}>;

export function SubmitButton({ idleLabel, isSubmitting, loadingLabel }: SubmitButtonProps) {
  return (
    <button
      className="motion-action flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      disabled={isSubmitting}
      type="submit"
    >
      {isSubmitting ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
      {isSubmitting ? loadingLabel : idleLabel}
    </button>
  );
}
