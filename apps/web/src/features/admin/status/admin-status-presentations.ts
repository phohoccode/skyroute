import {
  Archive,
  BadgeCheck,
  CheckCircle2,
  FilePenLine,
  LockKeyhole,
  Clock3,
  Eye,
  EyeOff,
  MessageSquareX,
  XCircle,
} from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';
import type {
  AdminDroneModelStatus,
  AdminRestrictedZoneStatus,
  AdminSafetyRuleStatus,
  AdminUserStatus,
  AuditResult,
  ProviderComponentStatus,
} from '@web/features/admin/api/admin-api';

export const userStatusPresentations = {
  ACTIVE: { icon: CheckCircle2, label: 'Đang hoạt động', variant: 'success' },
  ARCHIVED: { icon: Archive, label: 'Đã lưu trữ', variant: 'inactive' },
  LOCKED: { icon: LockKeyhole, label: 'Đã khóa', variant: 'danger' },
} satisfies Record<AdminUserStatus, StatusPresentation>;

type AdminLifecycleStatus =
  AdminDroneModelStatus | AdminRestrictedZoneStatus | AdminSafetyRuleStatus;

export const adminLifecyclePresentations = {
  ACTIVE: { icon: CheckCircle2, label: 'Đang hoạt động', variant: 'success' },
  ARCHIVED: { icon: Archive, label: 'Đã lưu trữ', variant: 'inactive' },
  DRAFT: { icon: FilePenLine, label: 'Bản nháp', variant: 'neutral' },
  PUBLISHED: { icon: BadgeCheck, label: 'Đã phát hành', variant: 'success' },
} satisfies Record<AdminLifecycleStatus, StatusPresentation>;

export const providerHealthPresentations = {
  DEGRADED: { icon: XCircle, label: 'Suy giảm', variant: 'warning' },
  DOWN: { icon: XCircle, label: 'Không khả dụng', variant: 'critical' },
  UNKNOWN: { label: 'Chưa xác định', variant: 'neutral' },
  UP: { icon: CheckCircle2, label: 'Hoạt động', variant: 'success' },
} satisfies Record<ProviderComponentStatus, StatusPresentation>;

export const readinessHealthPresentations = {
  NOT_READY: { icon: XCircle, label: 'Chưa sẵn sàng', variant: 'critical' },
  READY: { icon: CheckCircle2, label: 'Sẵn sàng', variant: 'success' },
} satisfies Record<'NOT_READY' | 'READY', StatusPresentation>;

export const operationalAlertStatePresentations = {
  ACTIVE: { label: 'Đang xảy ra', variant: 'warning' },
  RESOLVED: { icon: CheckCircle2, label: 'Đã xử lý', variant: 'inactive' },
} satisfies Record<'ACTIVE' | 'RESOLVED', StatusPresentation>;

export const templateModerationReportStatusPresentations = {
  DISMISSED: { label: 'Đã bỏ qua', variant: 'inactive' },
  OPEN: { icon: Clock3, label: 'Đang chờ xử lý', variant: 'progress' },
  RESOLVED: { icon: CheckCircle2, label: 'Đã xử lý', variant: 'success' },
} satisfies Record<'DISMISSED' | 'OPEN' | 'RESOLVED', StatusPresentation>;

export const templateModerationContentStatusPresentations = {
  HIDDEN: { icon: EyeOff, label: 'Đang bị ẩn', variant: 'warning' },
  REMOVED: { icon: MessageSquareX, label: 'Đã bị gỡ', variant: 'danger' },
  VISIBLE: { icon: Eye, label: 'Đang hiển thị', variant: 'success' },
} satisfies Record<'HIDDEN' | 'REMOVED' | 'VISIBLE', StatusPresentation>;

export const auditResultPresentations = {
  DENIED: { icon: LockKeyhole, label: 'Bị từ chối', variant: 'warning' },
  FAILED: { icon: XCircle, label: 'Thất bại', variant: 'danger' },
  SUCCEEDED: { icon: CheckCircle2, label: 'Thành công', variant: 'success' },
} satisfies Record<AuditResult, StatusPresentation>;

export const getUserStatusPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(userStatusPresentations, status);
export function getAdminStatusPresentation(status: string | null | undefined) {
  if (status !== null && status !== undefined) {
    if (Object.hasOwn(userStatusPresentations, status)) {
      return resolveStatusPresentation(userStatusPresentations, status);
    }
    if (Object.hasOwn(templateModerationReportStatusPresentations, status)) {
      return resolveStatusPresentation(templateModerationReportStatusPresentations, status);
    }
    if (Object.hasOwn(templateModerationContentStatusPresentations, status)) {
      return resolveStatusPresentation(templateModerationContentStatusPresentations, status);
    }
  }
  return resolveStatusPresentation(adminLifecyclePresentations, status);
}
export const getProviderHealthPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(providerHealthPresentations, status);
export const getScannerHealthPresentation = (
  assurance: 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE' | undefined,
  status: string | null | undefined,
) =>
  assurance === 'TEST_SCANNER'
    ? ({ label: 'Chế độ thử nghiệm', variant: 'warning' } satisfies StatusPresentation)
    : getProviderHealthPresentation(status);
export const getReadinessHealthPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(readinessHealthPresentations, status);
export const getOperationalAlertStatePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(operationalAlertStatePresentations, status);
export const getAuditResultPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(auditResultPresentations, status);
export function getEffectiveWindowPresentation(
  effectiveFrom: string | null,
  effectiveUntil: string | null,
  now = Date.now(),
): StatusPresentation | null {
  const startsAt = effectiveFrom === null ? null : Date.parse(effectiveFrom);
  const endsAt = effectiveUntil === null ? null : Date.parse(effectiveUntil);
  if (startsAt !== null && Number.isFinite(startsAt) && startsAt > now)
    return { icon: Clock3, label: 'Chưa có hiệu lực', variant: 'info' };
  if (endsAt !== null && Number.isFinite(endsAt) && endsAt <= now)
    return { icon: Archive, label: 'Đã hết hiệu lực', variant: 'inactive' };
  return null;
}
