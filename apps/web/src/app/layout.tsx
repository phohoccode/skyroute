import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { QueryProvider } from '@web/components/providers/query-provider';

import './globals.css';

export const metadata: Metadata = {
  title: 'SkyRoute',
};

type RootLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
