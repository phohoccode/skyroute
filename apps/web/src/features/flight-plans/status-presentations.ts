import {
  Archive,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FilePenLine,
  Info,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';
import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import type { FlightPlanStatus } from '@web/features/flight-plans/types';

export const flightPlanStatusPresentations = {
  ANALYZED: { icon: Info, label: 'Đã phân tích', variant: 'info' },
  ANALYZING: { icon: Clock3, label: 'Đang phân tích', variant: 'progress' },
  ANALYSIS_FAILED: { icon: XCircle, label: 'Phân tích thất bại', variant: 'danger' },
  CANCELLED: { icon: Archive, label: 'Đã hủy', variant: 'inactive' },
  COMPLETED: { icon: CheckCircle2, label: 'Hoàn thành', variant: 'success' },
  DRAFT: { icon: FilePenLine, label: 'Bản nháp', variant: 'neutral' },
  READY: { icon: CheckCircle2, label: 'Sẵn sàng', variant: 'success' },
} satisfies Record<FlightPlanStatus, StatusPresentation>;

export const analysisStatusPresentations = {
  COMPLETED: { icon: CheckCircle2, label: 'Hoàn thành', variant: 'success' },
  FAILED: { icon: XCircle, label: 'Thất bại', variant: 'danger' },
  QUEUED: { icon: Clock3, label: 'Đang chờ xử lý', variant: 'progress' },
  RUNNING: { icon: Clock3, label: 'Đang xử lý', variant: 'progress' },
} satisfies Record<AnalysisState['status'], StatusPresentation>;

export const safetyStatusPresentations = {
  BLOCKED: { icon: ShieldAlert, label: 'Bị chặn', variant: 'critical' },
  NOT_ANALYZED: { label: 'Chưa phân tích', variant: 'neutral' },
  READY: { icon: CheckCircle2, label: 'Sẵn sàng', variant: 'success' },
  READY_CANDIDATE: { icon: Info, label: 'Có thể đánh dấu Sẵn sàng', variant: 'info' },
  STALE: { icon: CircleAlert, label: 'Đã cũ', variant: 'warning' },
  STALE_INPUT: { icon: CircleAlert, label: 'Kế hoạch đã thay đổi', variant: 'warning' },
  WARNING: { icon: CircleAlert, label: 'Cảnh báo', variant: 'warning' },
} satisfies Record<
  'BLOCKED' | 'NOT_ANALYZED' | 'READY' | 'READY_CANDIDATE' | 'STALE' | 'STALE_INPUT' | 'WARNING',
  StatusPresentation
>;

export const routeCompletenessPresentations = {
  COMPLETE: { icon: CheckCircle2, label: 'Lộ trình hoàn chỉnh', variant: 'success' },
  INCOMPLETE: { icon: CircleAlert, label: 'Lộ trình chưa hoàn chỉnh', variant: 'warning' },
} satisfies Record<'COMPLETE' | 'INCOMPLETE', StatusPresentation>;

export const reportApplicabilityPresentations = {
  CURRENT: { icon: CheckCircle2, label: 'Hiện hành', variant: 'info' },
  NOT_LATEST: { icon: CircleAlert, label: 'Không phải mới nhất', variant: 'warning' },
  OUTDATED: { icon: CircleAlert, label: 'Đã lỗi thời', variant: 'warning' },
} satisfies Record<'CURRENT' | 'NOT_LATEST' | 'OUTDATED', StatusPresentation>;

export const analysisProviderPresentations = {
  AVAILABLE: { icon: Info, label: 'Có dữ liệu', variant: 'info' },
  FAILED: { icon: XCircle, label: 'Thu thập thất bại', variant: 'danger' },
  NOT_RUN: { label: 'Chưa thu thập', variant: 'neutral' },
  PARTIAL: { icon: CircleAlert, label: 'Dữ liệu một phần', variant: 'warning' },
  SUCCEEDED: { icon: CheckCircle2, label: 'Thu thập thành công', variant: 'success' },
  UNAVAILABLE: { icon: Archive, label: 'Không khả dụng', variant: 'inactive' },
} satisfies Record<
  'AVAILABLE' | 'FAILED' | 'NOT_RUN' | 'PARTIAL' | 'SUCCEEDED' | 'UNAVAILABLE',
  StatusPresentation
>;

export const weatherSamplePresentations = {
  FAILED: { icon: XCircle, label: 'Mẫu không khả dụng', variant: 'danger' },
  MISSING_FIELDS: { icon: CircleAlert, label: 'Thiếu một số trường', variant: 'warning' },
  STALE_FALLBACK: { icon: CircleAlert, label: 'Dữ liệu dự phòng đã cũ', variant: 'warning' },
  SUCCESS: { icon: CheckCircle2, label: 'Dữ liệu dự báo mới', variant: 'success' },
  UNSUPPORTED: { icon: Archive, label: 'Không có thời điểm dự báo', variant: 'inactive' },
} satisfies Record<
  'FAILED' | 'MISSING_FIELDS' | 'STALE_FALLBACK' | 'SUCCESS' | 'UNSUPPORTED',
  StatusPresentation
>;

export const terrainSamplePresentations = {
  FAILED: { icon: XCircle, label: 'Thu thập thất bại', variant: 'danger' },
  NO_DATA: { icon: CircleAlert, label: 'Thiếu dữ liệu độ cao', variant: 'warning' },
  SUCCESS: { icon: CheckCircle2, label: 'Khả dụng', variant: 'success' },
  UNSUPPORTED: { icon: Archive, label: 'Không được hỗ trợ', variant: 'inactive' },
} satisfies Record<'FAILED' | 'NO_DATA' | 'SUCCESS' | 'UNSUPPORTED', StatusPresentation>;

export const getFlightPlanStatusPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightPlanStatusPresentations, status);
export const getAnalysisStatusPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(analysisStatusPresentations, status);
export const getSafetyStatusPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(safetyStatusPresentations, status);
export const getRouteCompletenessPresentation = (complete: boolean) =>
  routeCompletenessPresentations[complete ? 'COMPLETE' : 'INCOMPLETE'];
export const getReportApplicabilityPresentation = (outdated: boolean, latest: boolean) =>
  reportApplicabilityPresentations[outdated ? 'OUTDATED' : latest ? 'CURRENT' : 'NOT_LATEST'];
export const getAnalysisProviderPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(analysisProviderPresentations, status);
export const getWeatherSamplePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(weatherSamplePresentations, status);
export const getTerrainSamplePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(terrainSamplePresentations, status);
