'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, UserPlus, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { registerAccount } from '../api/auth-api';
import { getAuthErrorMessage, getAuthFieldError } from '../errors/auth-error-messages';
import { useAuth } from '../hooks/use-auth';
import { registerSchema } from '../validation/auth-schemas';
import {
  AuthTextInput,
  FieldMessage,
  FormErrorAlert,
  PasswordInput,
  SubmitButton,
} from './auth-form-elements';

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
      const fieldError = getAuthFieldError(error, 'register');
      if (
        fieldError?.field === 'displayName' ||
        fieldError?.field === 'email' ||
        fieldError?.field === 'password' ||
        fieldError?.field === 'confirmPassword'
      ) {
        form.setError(
          fieldError.field,
          { message: fieldError.message, type: 'server' },
          { shouldFocus: true },
        );
      } else {
        setSubmitError(getAuthErrorMessage(error, 'register'));
      }
    }
  });

  if (state.status === 'loading') {
    return (
      <p className="motion-state-enter text-sm text-muted-foreground" role="status">
        Đang kiểm tra phiên...
      </p>
    );
  }

  return (
    <form className="space-y-5" noValidate onSubmit={onSubmit}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="display-name">
          Tên hiển thị
        </label>
        <AuthTextInput
          autoComplete="name"
          icon={UserRound}
          id="display-name"
          placeholder="Ví dụ: Nguyễn Minh Anh"
          aria-describedby={
            form.formState.errors.displayName === undefined ? undefined : 'display-name-error'
          }
          aria-invalid={form.formState.errors.displayName === undefined ? undefined : true}
          {...form.register('displayName')}
        />
        <FieldMessage
          error={form.formState.errors.displayName?.message}
          errorId="display-name-error"
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="email">
          Email
        </label>
        <AuthTextInput
          autoComplete="email"
          icon={Mail}
          id="email"
          inputMode="email"
          placeholder="tenban@example.com"
          type="email"
          aria-describedby={form.formState.errors.email === undefined ? undefined : 'email-error'}
          aria-invalid={form.formState.errors.email === undefined ? undefined : true}
          {...form.register('email')}
        />
        <FieldMessage error={form.formState.errors.email?.message} errorId="email-error" />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="password">
          Mật khẩu
        </label>
        <PasswordInput
          autoComplete="new-password"
          id="password"
          placeholder="Nhập mật khẩu"
          aria-describedby={
            form.formState.errors.password === undefined
              ? 'password-help'
              : 'password-help password-error'
          }
          aria-invalid={form.formState.errors.password === undefined ? undefined : true}
          {...form.register('password')}
        />
        <FieldMessage
          error={form.formState.errors.password?.message}
          errorId="password-error"
          helper="Dùng từ 12 đến 128 ký tự và không chỉ gồm khoảng trắng."
          helperId="password-help"
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="confirm-password">
          Xác nhận mật khẩu
        </label>
        <PasswordInput
          autoComplete="new-password"
          id="confirm-password"
          placeholder="Nhập lại mật khẩu"
          aria-describedby={
            form.formState.errors.confirmPassword === undefined
              ? undefined
              : 'confirm-password-error'
          }
          aria-invalid={form.formState.errors.confirmPassword === undefined ? undefined : true}
          {...form.register('confirmPassword')}
        />
        <FieldMessage
          error={form.formState.errors.confirmPassword?.message}
          errorId="confirm-password-error"
        />
      </div>
      {submitError === null ? null : <FormErrorAlert>{submitError}</FormErrorAlert>}
      <SubmitButton
        icon={UserPlus}
        idleLabel="Tạo tài khoản"
        isSubmitting={form.formState.isSubmitting}
        loadingLabel="Đang tạo tài khoản..."
      />
      <p className="text-center text-sm text-muted-foreground">
        Bạn đã có tài khoản?{' '}
        <Link
          className="motion-control rounded-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href="/login"
        >
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
