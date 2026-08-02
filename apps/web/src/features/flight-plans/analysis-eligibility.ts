import type { WaypointType } from './types';
import { isValidRouteCoordinate } from './validation/route-coordinate';

type EligibilityReason =
  | 'INVALID_ROUTE'
  | 'MISSING_HOME'
  | 'MISSING_WAYPOINT'
  | 'NOT_PERSISTED'
  | 'ROUTE_VERSION_MISMATCH'
  | 'SAVING'
  | 'UNSAVED_CHANGES';

export type AnalysisEligibility =
  | Readonly<{ eligible: true; flightPlanId: string; routeVersion: number; status: 'ELIGIBLE' }>
  | Readonly<{ eligible: false; message: string; reason: EligibilityReason; status: 'INELIGIBLE' }>;

type AnalysisEligibilityInput = Readonly<{
  flightPlanId: string | undefined;
  isRouteDirty: boolean;
  isSaving: boolean;
  routeComplete: boolean;
  routeVersion: number | undefined;
  waypoints: readonly Readonly<{
    latitude: number;
    longitude: number;
    type: WaypointType;
  }>[];
}>;

function ineligible(reason: EligibilityReason, message: string): AnalysisEligibility {
  return { eligible: false, message, reason, status: 'INELIGIBLE' };
}

export function getAnalysisEligibility(input: AnalysisEligibilityInput): AnalysisEligibility {
  if (input.isSaving) {
    return ineligible('SAVING', 'Hãy chờ lưu kế hoạch hoàn tất trước khi bắt đầu phân tích.');
  }
  if (input.flightPlanId === undefined) {
    return ineligible('NOT_PERSISTED', 'Hãy lưu kế hoạch bay trước khi bắt đầu phân tích.');
  }
  if (input.isRouteDirty) {
    return ineligible(
      'UNSAVED_CHANGES',
      'Lộ trình có thay đổi chưa lưu. Hãy lưu kế hoạch rồi bắt đầu phân tích.',
    );
  }
  if (input.waypoints.some((point) => !isValidRouteCoordinate(point))) {
    return ineligible(
      'INVALID_ROUTE',
      'Lộ trình có tọa độ không hợp lệ. Hãy sửa tọa độ và lưu lại trước khi phân tích.',
    );
  }
  if (input.waypoints[0]?.type !== 'HOME') {
    return ineligible(
      'MISSING_HOME',
      'Hãy thêm điểm xuất phát và lưu kế hoạch trước khi phân tích.',
    );
  }
  if (!input.waypoints.slice(1).some((point) => point.type === 'WAYPOINT')) {
    return ineligible(
      'MISSING_WAYPOINT',
      'Hãy thêm ít nhất một điểm hành trình và lưu kế hoạch trước khi phân tích.',
    );
  }
  if (!input.routeComplete) {
    return ineligible(
      'INVALID_ROUTE',
      'Lộ trình đã lưu chưa hoàn chỉnh. Hãy kiểm tra các điểm và lưu lại trước khi phân tích.',
    );
  }
  if (input.routeVersion === undefined) {
    return ineligible(
      'ROUTE_VERSION_MISMATCH',
      'Không xác định được phiên bản lộ trình đã lưu. Hãy tải lại kế hoạch trước khi phân tích.',
    );
  }

  return {
    eligible: true,
    flightPlanId: input.flightPlanId,
    routeVersion: input.routeVersion,
    status: 'ELIGIBLE',
  };
}

export function analysisEligibilityMessage(eligibility: AnalysisEligibility): string {
  return eligibility.eligible
    ? 'Kế hoạch đã lưu và sẵn sàng để bắt đầu phân tích.'
    : eligibility.message;
}
