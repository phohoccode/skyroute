'use client';

import { ArrowLeft, LogOut, Menu, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRouter } from 'nextjs-toploader/app';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { Separator } from '@web/components/ui/separator';
import { ViewportShell } from '@web/components/shared/viewport-shell';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@web/components/ui/sheet';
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
    <div className="flex h-full min-h-0 flex-col">
      <Link href="/" className="flex h-16 shrink-0 items-center gap-3 px-5">
        <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
          <ShieldCheck aria-hidden="true" className="size-4" />
        </span>
        <span className="text-sm font-semibold tracking-wide">Quản trị SkyRoute</span>
      </Link>
      <Separator />
      <nav
        aria-label="Điều hướng quản trị"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3"
      >
        {adminNavigation.map((item) => {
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
        })}
      </nav>
      <footer className="shrink-0 space-y-3 p-4">
        <Separator />
        <Link
          className="motion-action flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href="/dashboard"
          onClick={onNavigate}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Quay lại không gian làm việc
        </Link>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{state.user.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">{state.user.email}</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">Quản trị viên</p>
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

export function AdminShell({ children }: AdminShellProps) {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);

  const closeMobileNavigation = () => {
    setMobileNavigationOpen(false);
  };

  const mobileNavigation = (
    <SheetContent className="lg:hidden" id="admin-mobile-navigation">
      <SheetTitle className="sr-only">Điều hướng quản trị</SheetTitle>
      <SheetDescription className="sr-only">
        Chọn một mục để chuyển trang trong khu vực quản trị.
      </SheetDescription>
      <AdminNavigation onNavigate={closeMobileNavigation} />
    </SheetContent>
  );

  return (
    <Sheet open={mobileNavigationOpen} onOpenChange={setMobileNavigationOpen}>
      <ViewportShell
        contentId="admin-content"
        header={
          <>
            <SheetTrigger asChild>
              <button
                aria-controls="admin-mobile-navigation"
                aria-expanded={mobileNavigationOpen}
                aria-label="Mở điều hướng quản trị"
                className="motion-action grid size-11 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                type="button"
              >
                <Menu aria-hidden="true" className="size-5" />
              </button>
            </SheetTrigger>
            <p className="ml-3 text-sm font-medium text-muted-foreground">Quản trị</p>
          </>
        }
        mobileNavigation={mobileNavigation}
        navigation={<AdminNavigation />}
        shellTestId="admin-shell"
      >
        {children}
      </ViewportShell>
    </Sheet>
  );
}
