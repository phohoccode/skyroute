'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { getAuthErrorMessage } from '../errors/auth-error-messages';
import { useAuth } from '../hooks/use-auth';
import { getSafeReturnTo } from '../redirects';
import { loginSchema } from '../validation/auth-schemas';
import { FormErrorAlert, PasswordInput, SubmitButton } from './auth-form-elements';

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
      setSubmitError(getAuthErrorMessage(error, 'login'));
    }
  });

  if (state.status === 'loading') {
    return <p className="text-sm text-muted-foreground">Đang kiểm tra phiên...</p>;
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
        <p className="flex gap-2 text-sm text-success" role="status">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {statusMessage}
        </p>
      )}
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
          autoComplete="current-password"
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
      {submitError === null ? null : <FormErrorAlert>{submitError}</FormErrorAlert>}
      <SubmitButton
        idleLabel="Đăng nhập"
        isSubmitting={form.formState.isSubmitting}
        loadingLabel="Đang đăng nhập..."
      />
      <p className="text-center text-sm text-muted-foreground">
        Bạn chưa có tài khoản SkyRoute?{' '}
        <Link className="font-medium text-primary hover:underline" href="/register">
          Tạo tài khoản
        </Link>
      </p>
    </form>
  );
}
