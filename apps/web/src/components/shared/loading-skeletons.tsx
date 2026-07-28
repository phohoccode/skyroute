import type { ReactNode } from 'react';

import { cn } from '@web/lib/utils';

const rows = [0, 1, 2, 3];
const columns = [0, 1, 2, 3, 4];

export function SkeletonBlock({ className }: Readonly<{ className?: string }>) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-muted motion-reduce:animate-none', className)}
    />
  );
}

export function LoadingRegion({
  children,
  className,
  label,
}: Readonly<{ children: ReactNode; className?: string; label: string }>) {
  return (
    <div aria-label={label} className={cn('motion-state-enter', className)} role="status">
      <div aria-hidden="true">{children}</div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function PageHeaderSkeleton({ label = 'Đang tải trang' }: Readonly<{ label?: string }>) {
  return (
    <LoadingRegion className="space-y-3" label={label}>
      <SkeletonBlock className="h-7 w-48" />
      <SkeletonBlock className="h-4 w-full max-w-md" />
    </LoadingRegion>
  );
}

export function CollectionSkeleton({ label = 'Đang tải kết quả' }: Readonly<{ label?: string }>) {
  return (
    <LoadingRegion className="border-y" label={label}>
      <div className="hidden md:block">
        <div className="grid grid-cols-5 gap-4 border-b bg-muted/30 p-3">
          {columns.map((column) => (
            <SkeletonBlock className="h-4" key={column} />
          ))}
        </div>
        {rows.map((row) => (
          <div className="grid min-h-16 grid-cols-5 items-center gap-4 border-b p-3" key={row}>
            {columns.map((column) => (
              <SkeletonBlock className={cn('h-4', column === 0 ? 'w-4/5' : 'w-3/5')} key={column} />
            ))}
          </div>
        ))}
      </div>
      <div className="divide-y md:hidden">
        {rows.slice(0, 3).map((row) => (
          <div className="space-y-3 py-5" key={row}>
            <SkeletonBlock className="h-5 w-2/3" />
            <SkeletonBlock className="h-4 w-full" />
            <SkeletonBlock className="h-4 w-4/5" />
            <div className="flex gap-2 pt-1">
              <SkeletonBlock className="h-9 w-20" />
              <SkeletonBlock className="h-9 w-20" />
            </div>
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function DashboardSkeleton() {
  return (
    <LoadingRegion className="space-y-6" label="Đang tải trang tổng quan">
      <div className="space-y-3">
        <SkeletonBlock className="h-8 w-56" />
        <SkeletonBlock className="h-4 w-full max-w-lg" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {rows.map((item) => (
          <div className="space-y-3 border p-4" key={item}>
            <SkeletonBlock className="h-4 w-24" />
            <SkeletonBlock className="h-8 w-16" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SkeletonBlock className="h-72 w-full" />
        <SkeletonBlock className="h-72 w-full" />
      </div>
    </LoadingRegion>
  );
}

export function DetailSkeleton({
  label = 'Đang tải chi tiết',
  withMap = false,
}: Readonly<{ label?: string; withMap?: boolean }>) {
  return (
    <LoadingRegion className="space-y-6" label={label}>
      <div className="space-y-3">
        <SkeletonBlock className="h-8 w-64 max-w-full" />
        <SkeletonBlock className="h-4 w-full max-w-lg" />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 border p-5 lg:col-span-2">
          {rows.map((row) => (
            <div className="grid gap-2 sm:grid-cols-[9rem_1fr]" key={row}>
              <SkeletonBlock className="h-4 w-24" />
              <SkeletonBlock className="h-4 w-full" />
            </div>
          ))}
        </div>
        <div className="space-y-3 border p-5">
          <SkeletonBlock className="h-5 w-28" />
          <SkeletonBlock className="h-20 w-full" />
          <SkeletonBlock className="h-9 w-full" />
        </div>
      </div>
      {withMap ? <SkeletonBlock className="aspect-[16/9] min-h-80 w-full" /> : null}
    </LoadingRegion>
  );
}
