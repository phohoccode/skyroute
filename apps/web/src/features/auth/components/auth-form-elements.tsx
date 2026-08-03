'use client';

import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { forwardRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cn } from '@web/lib/utils';
import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { Button } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';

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
      <input className={cn(fieldControlStyles(), 'pl-10', className)} ref={ref} {...props} />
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
          className={cn(fieldControlStyles(), 'px-10 pr-12', className)}
          ref={ref}
          type={visible ? 'text' : 'password'}
          {...props}
        />
        <button
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className="motion-action absolute inset-y-0 right-0 grid min-w-11 place-items-center rounded-none text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
  return (
    <>
      {helper === undefined ? null : (
        <p className="text-sm leading-5 text-muted-foreground" id={helperId}>
          {helper}
        </p>
      )}
      <FieldErrorMessage id={errorId} message={error} />
    </>
  );
}

type FormErrorAlertProps = Readonly<{
  children: ReactNode;
}>;

export function FormErrorAlert({ children }: FormErrorAlertProps) {
  return <FormLevelError>{children}</FormLevelError>;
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
    <Button
      className="w-full px-4"
      disabled={disabled || isSubmitting}
      pending={isSubmitting}
      pendingLabel={loadingLabel}
      type="submit"
      variant="primary"
    >
      {Icon === undefined ? null : <Icon aria-hidden="true" className="size-4" />}
      {idleLabel}
    </Button>
  );
}
