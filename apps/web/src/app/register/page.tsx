import type { Metadata } from 'next';

import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';
import { RegisterForm } from '@web/features/auth/components/register-form';
import { noIndexRobots } from '@web/lib/site-config';

export const metadata: Metadata = {
  description: 'Tạo tài khoản để sử dụng không gian lập kế hoạch riêng tư của SkyRoute.',
  openGraph: null,
  robots: noIndexRobots,
  title: 'Tạo tài khoản',
  twitter: null,
};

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
