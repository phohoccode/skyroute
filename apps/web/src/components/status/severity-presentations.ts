import { AlertTriangle, CircleAlert, Info, ShieldAlert } from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';

export type StatusSeverity = 'BLOCKING' | 'CRITICAL' | 'ERROR' | 'INFO' | 'WARNING';

export const severityPresentations = {
  BLOCKING: { icon: ShieldAlert, label: 'Chặn', variant: 'critical' },
  CRITICAL: { icon: ShieldAlert, label: 'Nghiêm trọng', variant: 'critical' },
  ERROR: { icon: CircleAlert, label: 'Lỗi', variant: 'danger' },
  INFO: { icon: Info, label: 'Thông tin', variant: 'info' },
  WARNING: { icon: AlertTriangle, label: 'Cảnh báo', variant: 'warning' },
} satisfies Record<StatusSeverity, StatusPresentation>;

export function getSeverityPresentation(status: string | null | undefined): StatusPresentation {
  return resolveStatusPresentation(severityPresentations, status);
}
