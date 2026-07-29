import { AlertTriangle, ShieldBan } from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';

export const restrictedZoneTypePresentations = {
  PROHIBITED: { icon: ShieldBan, label: 'Cấm bay', variant: 'critical' },
  WARNING: { icon: AlertTriangle, label: 'Cảnh báo', variant: 'warning' },
} satisfies Record<'PROHIBITED' | 'WARNING', StatusPresentation>;

export const getRestrictedZoneTypePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(restrictedZoneTypePresentations, status);
