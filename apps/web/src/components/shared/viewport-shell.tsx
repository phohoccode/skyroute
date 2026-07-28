import type { ReactNode } from 'react';

import { cn } from '@web/lib/utils';

type ViewportShellProps = Readonly<{
  children: ReactNode;
  contentId: string;
  header: ReactNode;
  mobileNavigation?: ReactNode;
  navigation: ReactNode;
  shellTestId: string;
  skipLinkClassName?: string;
}>;

export function ViewportShell({
  children,
  contentId,
  header,
  mobileNavigation,
  navigation,
  shellTestId,
  skipLinkClassName,
}: ViewportShellProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-background" data-testid={shellTestId}>
      <a
        className={cn(
          'sr-only fixed left-4 top-4 z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only',
          skipLinkClassName,
        )}
        href={`#${contentId}`}
      >
        Chuyển đến nội dung
      </a>
      <aside className="hidden h-full w-60 shrink-0 border-r bg-card lg:block">{navigation}</aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid={`${shellTestId}-content`}>
        <header className="flex h-16 shrink-0 items-center border-b bg-card px-4 lg:px-6">
          {header}
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 lg:p-6" id={contentId}>
          <div className="motion-page-enter min-h-full">{children}</div>
        </main>
      </div>
      {mobileNavigation}
    </div>
  );
}
