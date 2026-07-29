import {
  Archive,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileCheck2,
  FileText,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';
import type {
  FlightLogProcessingStatus,
  FlightLogQualityStatus,
  FlightLogScanStatus,
  FlightLogSourceType,
} from '@web/features/flight-logs/types';

export const flightLogQualityPresentations = {
  CONFIRMED: { icon: CheckCircle2, label: 'Đã xác nhận', variant: 'success' },
  INCOMPLETE: { icon: CircleAlert, label: 'Chưa hoàn chỉnh', variant: 'warning' },
  INVALID: { icon: XCircle, label: 'Không hợp lệ', variant: 'danger' },
} satisfies Record<FlightLogQualityStatus, StatusPresentation>;

export const flightLogSourcePresentations = {
  CSV_UPLOAD: { icon: Upload, label: 'Tải lên CSV', variant: 'info' },
  MANUAL: { icon: FileText, label: 'Thủ công', variant: 'neutral' },
} satisfies Record<FlightLogSourceType, StatusPresentation>;

export const flightLogProcessingPresentations = {
  COMPLETED: { icon: CheckCircle2, label: 'Hoàn thành', variant: 'success' },
  ENQUEUE_FAILED: { icon: XCircle, label: 'Không thể xếp hàng', variant: 'danger' },
  FAILED: { icon: XCircle, label: 'Thất bại', variant: 'danger' },
  PROCESSING: { icon: Clock3, label: 'Đang xử lý', variant: 'progress' },
  QUEUED: { icon: Clock3, label: 'Đang chờ', variant: 'progress' },
  VALIDATED: { icon: FileCheck2, label: 'Đã xác thực', variant: 'info' },
} satisfies Record<FlightLogProcessingStatus, StatusPresentation>;

export const flightLogScanPresentations = {
  CLEAN: { icon: CheckCircle2, label: 'Tệp an toàn', variant: 'success' },
  INFECTED: { icon: ShieldAlert, label: 'Phát hiện tệp không an toàn', variant: 'critical' },
  LEGACY_TRUSTED: { icon: Archive, label: 'Đã xác minh theo cơ chế cũ', variant: 'inactive' },
  QUARANTINED: { icon: ShieldAlert, label: 'Đang cách ly', variant: 'warning' },
  SCANNING: { icon: ShieldAlert, label: 'Đang quét bảo mật', variant: 'progress' },
  SCAN_FAILED: { icon: XCircle, label: 'Quét bảo mật thất bại', variant: 'danger' },
  SCAN_QUEUED: { icon: Clock3, label: 'Đang chờ quét', variant: 'progress' },
} satisfies Record<FlightLogScanStatus, StatusPresentation>;

export const flightLogMetricPresentations = {
  CALCULATED: { icon: CheckCircle2, label: 'Đã tính', variant: 'success' },
  FAILED: { icon: XCircle, label: 'Thất bại', variant: 'danger' },
  UNAVAILABLE: { icon: Archive, label: 'Không khả dụng', variant: 'inactive' },
  UNDEFINED_PERCENTAGE: {
    icon: CircleAlert,
    label: 'Không xác định được tỷ lệ',
    variant: 'warning',
  },
} satisfies Record<
  'CALCULATED' | 'FAILED' | 'UNAVAILABLE' | 'UNDEFINED_PERCENTAGE',
  StatusPresentation
>;

export const getFlightLogQualityPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogQualityPresentations, status);
export const getFlightLogSourcePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogSourcePresentations, status);
export const getFlightLogProcessingPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogProcessingPresentations, status);
export const getFlightLogScanPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogScanPresentations, status);
export const getFlightLogMetricPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogMetricPresentations, status);
