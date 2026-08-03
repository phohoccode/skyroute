'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, LogIn, Mail } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { getAuthErrorMessage, getAuthFieldError } from '../errors/auth-error-messages';
import { useAuth } from '../hooks/use-auth';
import { getSafeReturnTo } from '../redirects';
import { loginSchema } from '../validation/auth-schemas';
import {
  AuthTextInput,
  FieldMessage,
  FormErrorAlert,
  PasswordInput,
  SubmitButton,
} from './auth-form-elements';

type LoginFormValues = z.input<typeof loginSchema>;

export { getSafeReturnTo } from '../redirects';

export function LoginForm() {
  const { login, state } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const requestedReturnTo = searchParams.get('returnTo');
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (state.status === 'authenticated') {
      router.replace(getSafeReturnTo(requestedReturnTo, state.user.role));
    }
  }, [requestedReturnTo, router, state]);

  const onSubmit = form.handleSubmit(async (input) => {
    setSubmitError(null);

    try {
      const user = await login(loginSchema.parse(input));
      router.replace(getSafeReturnTo(requestedReturnTo, user.role));
    } catch (error) {
      const fieldError = getAuthFieldError(error, 'login');
      if (fieldError?.field === 'email' || fieldError?.field === 'password') {
        form.setError(
          fieldError.field,
          { message: fieldError.message, type: 'server' },
          { shouldFocus: true },
        );
      } else {
        setSubmitError(getAuthErrorMessage(error, 'login'));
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

  const statusMessage =
    searchParams.get('passwordChanged') === '1'
      ? 'Mật khẩu đã được thay đổi. Hãy đăng nhập bằng mật khẩu mới.'
      : searchParams.get('registered') === '1'
        ? 'Tài khoản đã sẵn sàng. Hãy đăng nhập để tiếp tục.'
        : searchParams.get('sessionExpired') === '1'
          ? 'Phiên đã kết thúc. Hãy đăng nhập lại để tiếp tục.'
          : null;

  return (
    <form className="space-y-5" noValidate onSubmit={onSubmit}>
      {statusMessage === null ? null : (
        <p
          className="motion-feedback-enter flex gap-2 rounded-md border border-success/20 bg-success/5 px-3 py-2.5 text-sm leading-5 text-success"
          role="status"
        >
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {statusMessage}
        </p>
      )}
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="email">
          Email
        </label>
        <AuthTextInput
          autoComplete="email"
          icon={Mail}
          id="email"
          inputMode="email"
          type="email"
          placeholder="example@gmail.com"
          aria-describedby={form.formState.errors.email === undefined ? undefined : 'email-error'}
          aria-invalid={form.formState.errors.email === undefined ? undefined : true}
          {...form.register('email')}
        />
        <FieldMessage error={form.formState.errors.email?.message} errorId="email-error" />
      </div>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="password">
          Mật khẩu
        </label>
        <PasswordInput
          autoComplete="current-password"
          placeholder="Nhập mật khẩu"
          id="password"
          aria-describedby={
            form.formState.errors.password === undefined ? undefined : 'password-error'
          }
          aria-invalid={form.formState.errors.password === undefined ? undefined : true}
          {...form.register('password')}
        />
        <FieldMessage error={form.formState.errors.password?.message} errorId="password-error" />
      </div>
      {submitError === null ? null : <FormErrorAlert>{submitError}</FormErrorAlert>}
      <SubmitButton
        icon={LogIn}
        idleLabel="Đăng nhập"
        isSubmitting={form.formState.isSubmitting}
        loadingLabel="Đang đăng nhập..."
      />
      <p className="text-center text-sm text-muted-foreground">
        Bạn chưa có tài khoản SkyRoute?{' '}
        <Link
          className="motion-control rounded-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href="/register"
        >
          Tạo tài khoản
        </Link>
      </p>
    </form>
  );
}
