import { Suspense } from 'react';

import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';
import { LoginForm } from '@web/features/auth/components/login-form';

export default function LoginPage() {
  return (
    <AuthPageLayout
      description="Tiếp tục lập kế hoạch bằng tài khoản SkyRoute."
      heading="Đăng nhập vào không gian làm việc"
    >
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Đang chuẩn bị đăng nhập...</p>}
      >
        <LoginForm />
      </Suspense>
    </AuthPageLayout>
  );
}
