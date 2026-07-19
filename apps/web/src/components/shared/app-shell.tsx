'use client';

import { LogOut, Menu, Navigation, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { Separator } from '@web/components/ui/separator';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { getNavigationForRole } from '@web/features/navigation/navigation';
import { cn } from '@web/lib/utils';

type AppShellProps = Readonly<{
  children: ReactNode;
}>;

type NavigationContentProps = Readonly<{
  onNavigate?: () => void;
}>;

function NavigationContent({ onNavigate }: NavigationContentProps) {
  const pathname = usePathname();
  const { logout, state } = useAuth();

  if (state.status !== 'authenticated') {
    return null;
  }

  const items = getNavigationForRole(state.user.role);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 px-5">
        <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
          <Navigation aria-hidden="true" className="size-4" />
        </span>
        <span className="text-sm font-semibold tracking-wide">SkyRoute</span>
      </div>
      <Separator />
      <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
        {items.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;

          return (
            <Link
              className={cn(
                'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
              href={item.href}
              key={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
            >
              <Icon aria-hidden="true" className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-3 p-4">
        <Separator />
        <div className="min-w-0 pt-1">
          <p className="truncate text-sm font-medium">{state.user.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">{state.user.email}</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">{state.user.role}</p>
        </div>
        <button
          className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => void logout()}
          type="button"
        >
          <LogOut aria-hidden="true" className="size-4" />
          Sign out
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: AppShellProps) {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden border-r bg-card lg:block">
        <NavigationContent />
      </aside>
      <div className="min-w-0">
        <header className="flex h-16 items-center border-b bg-card px-4 lg:px-6">
          <button
            aria-controls="mobile-navigation"
            aria-expanded={mobileNavigationOpen}
            aria-label="Open navigation"
            className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            onClick={() => setMobileNavigationOpen(true)}
            type="button"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <div className="ml-2 lg:ml-0">
            <p className="text-sm font-semibold">Flight workspace</p>
            <p className="text-xs text-muted-foreground">Planning foundation</p>
          </div>
        </header>
        <main className="min-h-[calc(100vh-4rem)] p-4 lg:p-6">{children}</main>
      </div>
      {mobileNavigationOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-foreground/20"
            onClick={() => setMobileNavigationOpen(false)}
            type="button"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative h-full w-72 max-w-[85vw] border-r bg-card shadow-lg"
            id="mobile-navigation"
          >
            <button
              aria-label="Close navigation"
              className="absolute right-3 top-3 grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setMobileNavigationOpen(false)}
              type="button"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
            <NavigationContent onNavigate={() => setMobileNavigationOpen(false)} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
