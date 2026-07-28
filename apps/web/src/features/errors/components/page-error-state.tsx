'use client';

import { ArrowLeft, CircleAlert, House, LayoutDashboard, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { cn } from '@web/lib/utils';

export type ErrorStateAction =
  | Readonly<{ href: string; label: string; type: 'link' }>
  | Readonly<{ label: string; onClick(): void; type: 'button' }>;

type PageErrorStateProps = Readonly<{
  actions?: readonly ErrorStateAction[];
  children?: ReactNode;
  code: string;
  compact?: boolean;
  description: string;
  fallbackHref?: string;
  referenceId?: string | null;
  showBack?: boolean;
  title: string;
}>;

const actionClass =
  'motion-action inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto';

function actionIcon(label: string) {
  if (label.toLowerCase().includes('retry') || label.toLowerCase().includes('again')) {
    return <RefreshCw aria-hidden="true" className="size-4" />;
  }
  if (label.toLowerCase().includes('dashboard')) {
    return <LayoutDashboard aria-hidden="true" className="size-4" />;
  }
  return <House aria-hidden="true" className="size-4" />;
}

export function PageErrorState({
  actions = [],
  children,
  code,
  compact = false,
  description,
  fallbackHref = '/',
  referenceId = null,
  showBack = true,
  title,
}: PageErrorStateProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const router = useRouter();

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main
      className={cn(
        'grid w-full place-items-center px-4 py-10 sm:px-6',
        compact ? 'min-h-[24rem]' : 'min-h-[calc(100vh-4rem)]',
      )}
    >
      <section
        aria-labelledby="page-error-title"
        className="motion-state-enter w-full max-w-xl border-y py-8 text-center sm:py-10"
        role="alert"
      >
        <CircleAlert aria-hidden="true" className="mx-auto size-7 text-destructive" />
        <p className="mt-4 text-sm font-semibold text-muted-foreground">Lỗi {code}</p>
        <h1
          className="mt-2 text-2xl font-semibold outline-none"
          id="page-error-title"
          ref={headingRef}
          tabIndex={-1}
        >
          {title}
        </h1>
        <p className="mx-auto mt-3 max-w-md break-words text-sm leading-6 text-muted-foreground">
          {description}
        </p>
        {children}
        {referenceId ? (
          <p className="mt-4 break-all text-xs text-muted-foreground">
            Mã hỗ trợ: <span className="font-mono">{referenceId}</span>
          </p>
        ) : null}
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
          {actions.map((action, index) =>
            action.type === 'link' ? (
              <Link
                className={cn(
                  actionClass,
                  index === 0
                    ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                    : 'bg-background hover:bg-muted',
                )}
                href={action.href}
                key={`${action.label}-${action.href}`}
              >
                {actionIcon(action.label)}
                {action.label}
              </Link>
            ) : (
              <button
                className={cn(
                  actionClass,
                  index === 0
                    ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                    : 'bg-background hover:bg-muted',
                )}
                key={action.label}
                onClick={action.onClick}
                type="button"
              >
                {actionIcon(action.label)}
                {action.label}
              </button>
            ),
          )}
          {showBack ? (
            <button
              className={cn(actionClass, 'bg-background hover:bg-muted')}
              onClick={() => {
                if (window.history.length > 1) router.back();
                else router.replace(fallbackHref);
              }}
              type="button"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Quay lại
            </button>
          ) : null}
        </div>
      </section>
    </main>
  );
}
