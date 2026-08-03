'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'nextjs-toploader/app';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { FormEvent } from 'react';
import type { z } from 'zod';

import { changePassword } from '../api/auth-api';
import { getAuthErrorMessage, getAuthFieldError } from '../errors/auth-error-messages';
import { useAuth } from '../hooks/use-auth';
import { changePasswordSchema } from '../validation/auth-schemas';
import { FieldMessage, FormErrorAlert, PasswordInput, SubmitButton } from './auth-form-elements';

type ChangePasswordFormValues = z.input<typeof changePasswordSchema>;

export function ChangePasswordForm() {
  const { clearAfterPasswordChange, request } = useAuth();
  const router = useRouter();
  const submissionRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { confirmPassword: '', currentPassword: '', newPassword: '' },
  });

  const submitPasswordChange = async (input: ChangePasswordFormValues) => {
    setSubmitError(null);

    try {
      const value = changePasswordSchema.parse(input);
      await changePassword(request, {
        currentPassword: value.currentPassword,
        newPassword: value.newPassword,
      });
      clearAfterPasswordChange();
      router.replace('/login?passwordChanged=1');
    } catch (error) {
      const fieldError = getAuthFieldError(error, 'change-password');
      if (fieldError?.field === 'currentPassword' || fieldError?.field === 'newPassword') {
        form.setError(
          fieldError.field,
          { message: fieldError.message, type: 'server' },
          { shouldFocus: true },
        );
      } else {
        setSubmitError(getAuthErrorMessage(error, 'change-password'));
      }
    }
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (submissionRef.current) {
      event.preventDefault();
      return;
    }

    submissionRef.current = true;
    void form.handleSubmit(
      async (input) => {
        try {
          await submitPasswordChange(input);
        } finally {
          submissionRef.current = false;
        }
      },
      () => {
        submissionRef.current = false;
      },
    )(event);
  };

  return (
    <form className="mt-6 max-w-md space-y-5" noValidate onSubmit={onSubmit}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="current-password">
          Mật khẩu hiện tại
        </label>
        <PasswordInput
          placeholder="Nhập mật khẩu hiện tại"
          autoComplete="current-password"
          id="current-password"
          aria-describedby={
            form.formState.errors.currentPassword === undefined
              ? undefined
              : 'current-password-error'
          }
          aria-invalid={form.formState.errors.currentPassword === undefined ? undefined : true}
          {...form.register('currentPassword')}
        />
        <FieldMessage
          error={form.formState.errors.currentPassword?.message}
          errorId="current-password-error"
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="new-password">
          Mật khẩu mới
        </label>
        <PasswordInput
          placeholder="Nhập mật khẩu mới"
          autoComplete="new-password"
          id="new-password"
          aria-describedby={
            form.formState.errors.newPassword === undefined ? undefined : 'new-password-error'
          }
          aria-invalid={form.formState.errors.newPassword === undefined ? undefined : true}
          {...form.register('newPassword')}
        />
        <FieldMessage
          error={form.formState.errors.newPassword?.message}
          errorId="new-password-error"
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="confirm-new-password">
          Xác nhận mật khẩu mới
        </label>
        <PasswordInput
          placeholder="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          id="confirm-new-password"
          aria-describedby={
            form.formState.errors.confirmPassword === undefined
              ? undefined
              : 'confirm-new-password-error'
          }
          aria-invalid={form.formState.errors.confirmPassword === undefined ? undefined : true}
          {...form.register('confirmPassword')}
        />
        <FieldMessage
          error={form.formState.errors.confirmPassword?.message}
          errorId="confirm-new-password-error"
        />
      </div>
      {submitError === null ? null : <FormErrorAlert>{submitError}</FormErrorAlert>}
      <SubmitButton
        idleLabel="Đổi mật khẩu"
        isSubmitting={form.formState.isSubmitting}
        loadingLabel="Đang đổi mật khẩu..."
      />
    </form>
  );
}
