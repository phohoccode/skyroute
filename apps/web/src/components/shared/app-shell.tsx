'use client';

import { LogOut, Menu, Navigation, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Separator } from '@web/components/ui/separator';
import { ViewportShell } from '@web/components/shared/viewport-shell';
import { useModalFocus } from '@web/components/shared/accessibility';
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
            'motion-control flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-3 px-5">
        <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
          <Navigation aria-hidden="true" className="size-4" />
        </span>
        <span className="text-sm font-semibold tracking-wide">SkyRoute</span>
      </div>
      <Separator />
      <nav aria-label="Điều hướng chính" className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">Không gian làm việc</p>
          {renderItems(workspaceItems)}
        </div>
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">Tài khoản</p>
          {renderItems(settingsItems)}
        </div>
        {administrationItems.length === 0 ? null : (
          <div className="space-y-1">
            <p className="px-3 text-xs font-medium text-muted-foreground">Quản trị</p>
            {renderItems(administrationItems)}
          </div>
        )}
      </nav>
      <footer className="shrink-0 space-y-3 p-4">
        <Separator />
        <div className="min-w-0 pt-1">
          <p className="truncate text-sm font-medium">{state.user.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">{state.user.email}</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">{state.user.role}</p>
        </div>
        <button
          className="motion-action flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            onNavigate?.();
            void logout().finally(() => router.replace('/login'));
          }}
          type="button"
        >
          <LogOut aria-hidden="true" className="size-4" />
          Đăng xuất
        </button>
      </footer>
    </div>
  );
}

export function AppShell({ children }: AppShellProps) {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileDialogRef = useRef<HTMLElement>(null);
  useModalFocus(mobileNavigationOpen, mobileDialogRef, closeButtonRef);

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

  const mobileNavigation = mobileNavigationOpen ? (
    <div
      aria-label="Điều hướng không gian làm việc"
      aria-modal="true"
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
    >
      <button
        aria-label="Đóng điều hướng"
        className="motion-backdrop-enter absolute inset-0 bg-foreground/20"
        onClick={closeMobileNavigation}
        type="button"
      />
      <aside
        aria-label="Điều hướng di động"
        className="motion-sheet-enter relative h-full w-72 max-w-[85vw] border-r bg-card shadow-lg"
        id="mobile-navigation"
        ref={mobileDialogRef}
        tabIndex={-1}
      >
        <button
          aria-label="Đóng điều hướng"
          className="motion-action absolute right-3 top-3 grid size-11 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={closeMobileNavigation}
          ref={closeButtonRef}
          type="button"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
        <NavigationContent onNavigate={closeMobileNavigation} />
      </aside>
    </div>
  ) : null;

  return (
    <ViewportShell
      contentId="workspace-content"
      header={
        <>
          <button
            aria-controls="mobile-navigation"
            aria-expanded={mobileNavigationOpen}
            aria-label="Mở điều hướng"
            className="motion-action grid size-11 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            onClick={() => setMobileNavigationOpen(true)}
            ref={menuButtonRef}
            type="button"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <div className="ml-2 lg:ml-0">
            <p className="text-sm font-semibold">Không gian chuyến bay</p>
            <p className="text-xs text-muted-foreground">Nền tảng lập kế hoạch</p>
          </div>
        </>
      }
      mobileNavigation={mobileNavigation}
      navigation={<NavigationContent />}
      shellTestId="workspace-shell"
      skipLinkClassName="z-[60]"
    >
      {children}
    </ViewportShell>
  );
}
