import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';
import { RegisterForm } from '@web/features/auth/components/register-form';

export default function RegisterPage() {
  return (
    <AuthPageLayout
      compact
      description="Tạo tài khoản để bắt đầu lập lộ trình bay trong SkyRoute."
      heading="Tạo tài khoản"
    >
      <RegisterForm />
    </AuthPageLayout>
  );
}
