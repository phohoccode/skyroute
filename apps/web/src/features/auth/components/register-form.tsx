'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { registerAccount } from '../api/auth-api';
import { getAuthErrorMessage } from '../errors/auth-error-messages';
import { useAuth } from '../hooks/use-auth';
import { registerSchema } from '../validation/auth-schemas';
import { FormErrorAlert, PasswordInput, SubmitButton } from './auth-form-elements';

type RegisterFormValues = z.input<typeof registerSchema>;

export function RegisterForm() {
  const { state } = useAuth();
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { confirmPassword: '', displayName: '', email: '', password: '' },
  });

  useEffect(() => {
    if (state.status === 'authenticated') {
      router.replace('/dashboard');
    }
  }, [router, state.status]);

  const onSubmit = form.handleSubmit(async (input) => {
    setSubmitError(null);

    try {
      const value = registerSchema.parse(input);
      await registerAccount({
        displayName: value.displayName,
        email: value.email,
        password: value.password,
      });
      router.replace('/login?registered=1');
    } catch (error) {
      setSubmitError(getAuthErrorMessage(error, 'register'));
    }
  });

  if (state.status === 'loading') {
    return <p className="text-sm text-muted-foreground">Đang kiểm tra phiên...</p>;
  }

  return (
    <form className="space-y-5" noValidate onSubmit={onSubmit}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="display-name">
          Tên hiển thị
        </label>
        <input
          autoComplete="name"
          className="motion-control h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          id="display-name"
          aria-describedby={
            form.formState.errors.displayName === undefined ? undefined : 'display-name-error'
          }
          aria-invalid={form.formState.errors.displayName === undefined ? undefined : true}
          {...form.register('displayName')}
        />
        {form.formState.errors.displayName === undefined ? null : (
          <p className="text-sm text-destructive" id="display-name-error">
            {form.formState.errors.displayName.message}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="email">
          Email
        </label>
        <input
          autoComplete="email"
          className="motion-control h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          id="email"
          inputMode="email"
          type="email"
          aria-describedby={form.formState.errors.email === undefined ? undefined : 'email-error'}
          aria-invalid={form.formState.errors.email === undefined ? undefined : true}
          {...form.register('email')}
        />
        {form.formState.errors.email === undefined ? null : (
          <p className="text-sm text-destructive" id="email-error">
            {form.formState.errors.email.message}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="password">
          Mật khẩu
        </label>
        <PasswordInput
          autoComplete="new-password"
          id="password"
          aria-describedby={
            form.formState.errors.password === undefined ? undefined : 'password-error'
          }
          aria-invalid={form.formState.errors.password === undefined ? undefined : true}
          {...form.register('password')}
        />
        {form.formState.errors.password === undefined ? null : (
          <p className="text-sm text-destructive" id="password-error">
            {form.formState.errors.password.message}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="confirm-password">
          Xác nhận mật khẩu
        </label>
        <PasswordInput
          autoComplete="new-password"
          id="confirm-password"
          aria-describedby={
            form.formState.errors.confirmPassword === undefined
              ? undefined
              : 'confirm-password-error'
          }
          aria-invalid={form.formState.errors.confirmPassword === undefined ? undefined : true}
          {...form.register('confirmPassword')}
        />
        {form.formState.errors.confirmPassword === undefined ? null : (
          <p className="text-sm text-destructive" id="confirm-password-error">
            {form.formState.errors.confirmPassword.message}
          </p>
        )}
      </div>
      {submitError === null ? null : <FormErrorAlert>{submitError}</FormErrorAlert>}
      <SubmitButton
        idleLabel="Tạo tài khoản"
        isSubmitting={form.formState.isSubmitting}
        loadingLabel="Đang tạo tài khoản..."
      />
      <p className="text-center text-sm text-muted-foreground">
        Bạn đã có tài khoản?{' '}
        <Link className="font-medium text-primary hover:underline" href="/login">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
