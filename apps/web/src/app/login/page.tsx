import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';
import { LoginForm } from '@web/features/auth/components/login-form';
import { noIndexRobots } from '@web/lib/site-config';

export const metadata: Metadata = {
  description: 'Đăng nhập để tiếp tục sử dụng không gian làm việc riêng tư của SkyRoute.',
  openGraph: null,
  robots: noIndexRobots,
  title: 'Đăng nhập',
  twitter: null,
};

export default function LoginPage() {
  return (
    <AuthPageLayout
      description="Tiếp tục lập kế hoạch bằng tài khoản SkyRoute."
      heading="Đăng nhập SkyRoute"
    >
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Đang chuẩn bị đăng nhập...</p>}
      >
        <LoginForm />
      </Suspense>
    </AuthPageLayout>
  );
}
