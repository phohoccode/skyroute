import { Archive, CheckCircle2, CircleAlert, XCircle } from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';

export const freshnessStatusPresentations = {
  EXPIRED: { icon: Archive, label: 'Đã hết hạn', variant: 'inactive' },
  FRESH: { icon: CheckCircle2, label: 'Mới', variant: 'success' },
  OUTDATED_PROVIDER_DATA: {
    icon: CircleAlert,
    label: 'Dữ liệu nhà cung cấp đã cũ',
    variant: 'warning',
  },
  STALE: { icon: CircleAlert, label: 'Đã cũ', variant: 'warning' },
  STALE_FALLBACK: { icon: CircleAlert, label: 'Dữ liệu dự phòng đã cũ', variant: 'warning' },
  UNAVAILABLE: { icon: XCircle, label: 'Không khả dụng', variant: 'inactive' },
  UNKNOWN: { label: 'Chưa xác định', variant: 'neutral' },
} satisfies Record<
  | 'EXPIRED'
  | 'FRESH'
  | 'OUTDATED_PROVIDER_DATA'
  | 'STALE'
  | 'STALE_FALLBACK'
  | 'UNAVAILABLE'
  | 'UNKNOWN',
  StatusPresentation
>;

export const getFreshnessStatusPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(freshnessStatusPresentations, status);
