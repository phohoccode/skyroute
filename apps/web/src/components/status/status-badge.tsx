import type { ReactNode } from 'react';

import type {
  BadgeSemanticVariant,
  StatusPresentation,
} from '@web/components/status/status-presentation';
import { cn } from '@web/lib/utils';

const variantClasses: Record<BadgeSemanticVariant, string> = {
  critical:
    'border-[var(--status-critical-border)] bg-[var(--status-critical-background)] text-[var(--status-critical-foreground)]',
  danger:
    'border-[var(--status-danger-border)] bg-[var(--status-danger-background)] text-[var(--status-danger-foreground)]',
  inactive:
    'border-[var(--status-inactive-border)] bg-[var(--status-inactive-background)] text-[var(--status-inactive-foreground)]',
  info: 'border-[var(--status-info-border)] bg-[var(--status-info-background)] text-[var(--status-info-foreground)]',
  neutral:
    'border-[var(--status-neutral-border)] bg-[var(--status-neutral-background)] text-[var(--status-neutral-foreground)]',
  progress:
    'border-[var(--status-progress-border)] bg-[var(--status-progress-background)] text-[var(--status-progress-foreground)]',
  success:
    'border-[var(--status-success-border)] bg-[var(--status-success-background)] text-[var(--status-success-foreground)]',
  warning:
    'border-[var(--status-warning-border)] bg-[var(--status-warning-background)] text-[var(--status-warning-foreground)]',
};

const sizeClasses = {
  md: 'min-h-7 px-2.5 py-1 text-sm',
  sm: 'min-h-6 px-2 py-0.5 text-xs',
} as const;

export function StatusBadge({
  prefix,
  presentation,
  size = 'sm',
}: Readonly<{
  prefix?: ReactNode;
  presentation: StatusPresentation;
  size?: keyof typeof sizeClasses;
}>) {
  const Icon = presentation.icon;
  return (
    <span
      className={cn(
        'motion-status inline-flex max-w-full items-center gap-1.5 rounded-none border font-semibold leading-5 whitespace-normal',
        sizeClasses[size],
        variantClasses[presentation.variant],
      )}
      data-size={size}
      data-variant={presentation.variant}
    >
      {Icon === undefined ? null : <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
      <span className="min-w-0 break-words whitespace-nowrap text-center">
        {prefix === undefined ? null : <>{prefix}: </>}
        {presentation.label}
      </span>
    </span>
  );
}
