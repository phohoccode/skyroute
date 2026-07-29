import {
  AlertCircle,
  CheckCircle2,
  CircleAlert,
  Database,
  FilePenLine,
  ShieldAlert,
} from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';
import type { DashboardAlertSeverity } from '@web/features/dashboard/types';

export const dashboardAlertPresentations = {
  BLOCKING: { icon: ShieldAlert, label: 'Chặn', variant: 'critical' },
  INFO: { icon: AlertCircle, label: 'Thông tin', variant: 'info' },
  WARNING: { icon: CircleAlert, label: 'Cảnh báo', variant: 'warning' },
} satisfies Record<DashboardAlertSeverity, StatusPresentation>;

export const getDashboardAlertPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(dashboardAlertPresentations, status);

export const dashboardDataStatePresentations = {
  CURRENT: { icon: CheckCircle2, label: 'Hiện hành', variant: 'success' },
  NOT_ANALYZED: { icon: FilePenLine, label: 'Chưa phân tích', variant: 'neutral' },
  OUTDATED_PROVIDER_DATA: {
    icon: CircleAlert,
    label: 'Dữ liệu nhà cung cấp đã cũ',
    variant: 'warning',
  },
  STALE_INPUT: { icon: CircleAlert, label: 'Dữ liệu đầu vào đã cũ', variant: 'warning' },
} satisfies Record<
  'CURRENT' | 'NOT_ANALYZED' | 'OUTDATED_PROVIDER_DATA' | 'STALE_INPUT',
  StatusPresentation
>;

export const droneSourcePresentations = {
  CUSTOM: { icon: FilePenLine, label: 'Tùy chỉnh', variant: 'neutral' },
  STANDARD: { icon: Database, label: 'Tiêu chuẩn', variant: 'info' },
} satisfies Record<'CUSTOM' | 'STANDARD', StatusPresentation>;

export const getDashboardDataStatePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(dashboardDataStatePresentations, status);
export const getDroneSourcePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(droneSourcePresentations, status);
