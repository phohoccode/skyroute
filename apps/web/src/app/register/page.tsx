import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';
import { RegisterForm } from '@web/features/auth/components/register-form';

export default function RegisterPage() {
  return (
    <AuthPageLayout
      description="Create an account to begin planning flight routes in SkyRoute."
      heading="Create your account"
    >
      <RegisterForm />
    </AuthPageLayout>
  );
}
