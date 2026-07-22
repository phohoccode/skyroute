import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { QueryProvider } from '@web/components/providers/query-provider';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';

import './globals.css';

export const metadata: Metadata = {
  description:
    'Drone flight planning and risk-assessment support with traceable route, battery, provider, and safety-rule context.',
  title: {
    default: 'SkyRoute | Drone flight planning',
    template: '%s | SkyRoute',
  },
};

type RootLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
