import { Suspense } from 'react';

import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';
import { LoginForm } from '@web/features/auth/components/login-form';

export default function LoginPage() {
  return (
    <AuthPageLayout
      description="Continue planning with your SkyRoute account."
      heading="Sign in to your workspace"
    >
      <Suspense fallback={<p className="text-sm text-muted-foreground">Preparing sign in...</p>}>
        <LoginForm />
      </Suspense>
    </AuthPageLayout>
  );
}
