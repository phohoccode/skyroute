import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { AppTopLoader } from '@web/components/navigation/app-top-loader';
import { QueryProvider } from '@web/components/providers/query-provider';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';

import './globals.css';

export const metadata: Metadata = {
  description:
    'Hỗ trợ lập kế hoạch bay drone và đánh giá rủi ro với dữ liệu lộ trình, pin, nhà cung cấp và quy tắc an toàn có thể truy vết.',
  title: {
    default: 'SkyRoute | Lập kế hoạch bay drone',
    template: '%s | SkyRoute',
  },
};

type RootLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="vi">
      <body>
        <AppTopLoader />
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
