import { CircleHelp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type BadgeSemanticVariant =
  'critical' | 'danger' | 'inactive' | 'info' | 'neutral' | 'progress' | 'success' | 'warning';

export type StatusPresentation = Readonly<{
  icon?: LucideIcon;
  label: string;
  variant: BadgeSemanticVariant;
}>;

export const unknownStatusPresentation: StatusPresentation = {
  icon: CircleHelp,
  label: 'Chưa xác định',
  variant: 'neutral',
};

export const notApplicableStatusPresentation: StatusPresentation = {
  label: 'Không bắt buộc',
  variant: 'neutral',
};

export function resolveStatusPresentation<TStatus extends string>(
  presentations: Readonly<Record<TStatus, StatusPresentation>>,
  status: string | null | undefined,
): StatusPresentation {
  if (status === null || status === undefined || !Object.hasOwn(presentations, status))
    return unknownStatusPresentation;
  return presentations[status as TStatus];
}
