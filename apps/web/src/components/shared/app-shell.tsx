'use client';

import { LogOut, Menu, Navigation, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Separator } from '@web/components/ui/separator';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import {
  getNavigationForRole,
  isNavigationItemActive,
  type NavigationItem,
} from '@web/features/navigation/navigation';
import { cn } from '@web/lib/utils';

type AppShellProps = Readonly<{
  children: ReactNode;
}>;

type NavigationContentProps = Readonly<{
  onNavigate?: () => void;
}>;

function NavigationContent({ onNavigate }: NavigationContentProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, state } = useAuth();

  if (state.status !== 'authenticated') {
    return null;
  }

  const workspaceItems = getNavigationForRole(state.user.role, ['WORKSPACE']);
  const settingsItems = getNavigationForRole(state.user.role, ['SETTINGS']);
  const administrationItems = getNavigationForRole(state.user.role, ['ADMINISTRATION']).filter(
    (item) => item.id === 'admin-overview',
  );
  const renderItems = (items: readonly NavigationItem[]) =>
    items.map((item) => {
      const Icon = item.icon;
      const active = isNavigationItemActive(item, pathname);

      return (
        <Link
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            active
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
          href={item.href}
          key={item.id}
          onClick={onNavigate}
        >
          <Icon aria-hidden="true" className="size-4" />
          {item.label}
        </Link>
      );
    });

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 px-5">
        <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
          <Navigation aria-hidden="true" className="size-4" />
        </span>
        <span className="text-sm font-semibold tracking-wide">SkyRoute</span>
      </div>
      <Separator />
      <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto p-3">
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">Workspace</p>
          {renderItems(workspaceItems)}
        </div>
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">Account</p>
          {renderItems(settingsItems)}
        </div>
        {administrationItems.length === 0 ? null : (
          <div className="space-y-1">
            <p className="px-3 text-xs font-medium text-muted-foreground">Administration</p>
            {renderItems(administrationItems)}
          </div>
        )}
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
          onClick={() => {
            onNavigate?.();
            void logout().finally(() => router.replace('/login'));
          }}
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
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const closeMobileNavigation = () => {
    setMobileNavigationOpen(false);
    requestAnimationFrame(() => menuButtonRef.current?.focus());
  };

  useEffect(() => {
    if (!mobileNavigationOpen) return;
    closeButtonRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMobileNavigation();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [mobileNavigationOpen]);

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        className="sr-only fixed left-4 top-4 z-[60] rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only"
        href="#workspace-content"
      >
        Skip to content
      </a>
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
            ref={menuButtonRef}
            type="button"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <div className="ml-2 lg:ml-0">
            <p className="text-sm font-semibold">Flight workspace</p>
            <p className="text-xs text-muted-foreground">Planning foundation</p>
          </div>
        </header>
        <main className="min-h-[calc(100vh-4rem)] p-4 lg:p-6" id="workspace-content">
          {children}
        </main>
      </div>
      {mobileNavigationOpen ? (
        <div
          aria-label="Workspace navigation"
          aria-modal="true"
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
        >
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-foreground/20"
            onClick={closeMobileNavigation}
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
              onClick={closeMobileNavigation}
              ref={closeButtonRef}
              type="button"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
            <NavigationContent onNavigate={closeMobileNavigation} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
