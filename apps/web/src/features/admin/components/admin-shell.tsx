'use client';

import { ArrowLeft, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Separator } from '@web/components/ui/separator';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { getNavigationForRole, isNavigationItemActive } from '@web/features/navigation/navigation';
import { cn } from '@web/lib/utils';

type AdminShellProps = Readonly<{ children: ReactNode }>;

function AdminNavigation({ onNavigate }: Readonly<{ onNavigate?: () => void }>) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, state } = useAuth();

  if (state.status !== 'authenticated') return null;
  const adminNavigation = getNavigationForRole(state.user.role, ['ADMINISTRATION']);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 px-5">
        <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
          <ShieldCheck aria-hidden="true" className="size-4" />
        </span>
        <span className="text-sm font-semibold tracking-wide">SkyRoute Admin</span>
      </div>
      <Separator />
      <nav aria-label="Administration navigation" className="flex-1 space-y-1 p-3">
        {adminNavigation.map((item) => {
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
        })}
      </nav>
      <div className="space-y-3 p-4">
        <Separator />
        <Link
          className="flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href="/dashboard"
          onClick={onNavigate}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to workspace
        </Link>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{state.user.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">{state.user.email}</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">Administrator</p>
        </div>
        <button
          className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

export function AdminShell({ children }: AdminShellProps) {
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
        className="sr-only fixed left-4 top-4 z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only"
        href="#admin-content"
      >
        Skip to content
      </a>
      <aside className="hidden border-r bg-card lg:block">
        <AdminNavigation />
      </aside>
      <div className="min-w-0">
        <header className="flex h-16 items-center border-b bg-card px-4 lg:px-6">
          <button
            aria-controls="admin-mobile-navigation"
            aria-expanded={mobileNavigationOpen}
            aria-label="Open administration navigation"
            className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            onClick={() => setMobileNavigationOpen(true)}
            ref={menuButtonRef}
            type="button"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <p className="ml-3 text-sm font-medium text-muted-foreground">Administration</p>
        </header>
        <main id="admin-content" className="min-w-0 p-4 lg:p-6">
          {children}
        </main>
      </div>
      {mobileNavigationOpen ? (
        <div
          aria-label="Administration navigation"
          aria-modal="true"
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
        >
          <button
            aria-label="Close administration navigation"
            className="absolute inset-0 bg-foreground/30"
            onClick={closeMobileNavigation}
            type="button"
          />
          <aside
            className="relative h-full w-72 max-w-[calc(100%-3rem)] border-r bg-card shadow-xl"
            id="admin-mobile-navigation"
          >
            <button
              aria-label="Close administration navigation"
              className="absolute right-3 top-3 grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={closeMobileNavigation}
              ref={closeButtonRef}
              type="button"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
            <AdminNavigation onNavigate={closeMobileNavigation} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
