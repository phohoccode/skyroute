import { JSON_REQUEST_HEADERS } from '@web/features/auth/api/api-client';
import type { RequestWithSession } from '@web/features/auth/api/api-client';

import type {
  FlightPlan,
  FlightPlanListFilter,
  FlightPlanListPage,
  FlightPlanMetadataInput,
  FlightPlanRouteInput,
  FlightPlanReport,
  RouteCalculation,
  MarkFlightPlanReadyInput,
} from '../types';

export const flightPlanQueryKeys = {
  all: ['flight-plans'] as const,
  detail: (id: string) => ['flight-plans', id] as const,
  list: (filter: FlightPlanListFilter) => ['flight-plans', 'list', filter] as const,
  report: (id: string) => ['flight-plans', id, 'report'] as const,
  routeCalculation: (id: string, routeVersion: number) =>
    ['flight-plans', id, 'route-calculation', routeVersion] as const,
};

export const flightPlanSelectionFilter = { page: 1, pageSize: 100 } as const;

function listPath(filter: FlightPlanListFilter): string {
  const query = new URLSearchParams({
    page: String(filter.page),
    pageSize: String(filter.pageSize),
  });

  if (filter.status !== undefined) query.set('status', filter.status);
  if (filter.search !== undefined && filter.search.trim().length > 0) {
    query.set('search', filter.search.trim());
  }

  const suffix = query.toString();
  return suffix.length === 0 ? '/flight-plans' : `/flight-plans?${suffix}`;
}

export function getFlightPlans(
  request: RequestWithSession,
  filter: FlightPlanListFilter,
  signal?: AbortSignal,
): Promise<FlightPlanListPage> {
  return request<FlightPlanListPage>(
    listPath(filter),
    signal === undefined ? undefined : { signal },
  );
}

export function getFlightPlan(request: RequestWithSession, id: string): Promise<FlightPlan> {
  return request<FlightPlan>(`/flight-plans/${id}`);
}

export function getRouteCalculation(
  request: RequestWithSession,
  id: string,
): Promise<RouteCalculation> {
  return request<RouteCalculation>(`/flight-plans/${id}/route-calculation`);
}

export function getFlightPlanReport(
  request: RequestWithSession,
  id: string,
  analysisId?: string,
): Promise<FlightPlanReport> {
  const query = analysisId === undefined ? '' : `?analysisId=${encodeURIComponent(analysisId)}`;

  return request<FlightPlanReport>(`/flight-plans/${id}/report${query}`);
}

export function markFlightPlanReady(
  request: RequestWithSession,
  id: string,
  input: MarkFlightPlanReadyInput,
): Promise<FlightPlan> {
  return request<FlightPlan>(`/flight-plans/${id}/ready`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function createFlightPlan(
  request: RequestWithSession,
  input: FlightPlanMetadataInput,
): Promise<FlightPlan> {
  return request<FlightPlan>('/flight-plans', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({
      name: input.name,
      userDroneId: input.userDroneId,
      batteryId: input.batteryId,
      scheduledAt: input.scheduledAt,
      reservePercent: input.reservePercent,
    }),
  });
}

export function updateFlightPlan(
  request: RequestWithSession,
  id: string,
  input: FlightPlanMetadataInput,
): Promise<FlightPlan> {
  return request<FlightPlan>(`/flight-plans/${id}`, {
    method: 'PATCH',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function replaceFlightPlanWaypoints(
  request: RequestWithSession,
  id: string,
  input: FlightPlanRouteInput,
): Promise<FlightPlan> {
  return request<FlightPlan>(`/flight-plans/${id}/waypoints`, {
    method: 'PUT',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function cloneFlightPlan(request: RequestWithSession, id: string): Promise<FlightPlan> {
  return request<FlightPlan>(`/flight-plans/${id}/clone`, { method: 'POST' });
}

export function archiveFlightPlan(request: RequestWithSession, id: string): Promise<FlightPlan> {
  return request<FlightPlan>(`/flight-plans/${id}`, { method: 'DELETE' });
}
