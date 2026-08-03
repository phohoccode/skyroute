import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { AppTopLoader } from '@web/components/navigation/app-top-loader';
import { QueryProvider } from '@web/components/providers/query-provider';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { noIndexRobots, siteConfig } from '@web/lib/site-config';

import './globals.css';

export const metadata: Metadata = {
  applicationName: siteConfig.name,
  description: siteConfig.description,
  manifest: '/manifest.webmanifest',
  metadataBase: siteConfig.url,
  robots: noIndexRobots,
  title: {
    default: 'SkyRoute - Lập kế hoạch bay drone',
    template: '%s | SkyRoute',
  },
};

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { color: '#ffffff', media: '(prefers-color-scheme: light)' },
    { color: '#0f172a', media: '(prefers-color-scheme: dark)' },
  ],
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
