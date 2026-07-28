'use client';

import { ArrowRight, LayoutDashboard, ShieldUser } from 'lucide-react';
import Link from 'next/link';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import { cn } from '@web/lib/utils';

type LandingActionsProps = Readonly<{
  compact?: boolean;
  inverse?: boolean;
}>;

const buttonClass =
  'motion-action inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto';

export function LandingActions({ compact = false, inverse = false }: LandingActionsProps) {
  const { state } = useAuth();

  if (state.status === 'loading') {
    return (
      <div
        aria-label="Đang kiểm tra phiên"
        className={cn('flex min-h-10 gap-3', compact ? 'w-44' : 'w-full sm:w-80')}
        role="status"
      >
        <span
          aria-hidden="true"
          className="h-10 w-full animate-pulse rounded-md bg-muted/40 motion-reduce:animate-none"
        />
      </div>
    );
  }

  if (state.status === 'authenticated') {
    return (
      <div className={cn('flex gap-3', compact ? 'flex-row' : 'flex-col sm:flex-row')}>
        <Link
          className={cn(
            buttonClass,
            compact && 'w-auto px-3',
            inverse
              ? 'border-white bg-white text-slate-950 hover:bg-slate-100'
              : 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
          )}
          href="/dashboard"
        >
          <LayoutDashboard aria-hidden="true" className="size-4" />
          Mở trang tổng quan
        </Link>
        {state.user.role === 'ADMIN' && !compact ? (
          <Link
            className={cn(
              buttonClass,
              inverse
                ? 'border-white/60 bg-black/20 text-white hover:bg-black/35'
                : 'bg-background hover:bg-muted',
            )}
            href="/admin"
          >
            <ShieldUser aria-hidden="true" className="size-4" />
            Quản trị
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn('flex gap-3', compact ? 'flex-row' : 'flex-col sm:flex-row')}>
      <Link
        className={cn(
          buttonClass,
          compact && 'w-auto px-3',
          inverse
            ? 'border-white bg-white text-slate-950 hover:bg-slate-100'
            : 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
        )}
        href="/register"
      >
        Tạo tài khoản
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
      <Link
        className={cn(
          buttonClass,
          compact && 'w-auto px-3',
          inverse
            ? 'border-white/60 bg-black/20 text-white hover:bg-black/35'
            : 'bg-background hover:bg-muted',
        )}
        href="/login"
      >
        Đăng nhập
      </Link>
    </div>
  );
}
