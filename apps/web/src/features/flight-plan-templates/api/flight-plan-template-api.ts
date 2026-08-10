import { JSON_REQUEST_HEADERS, type RequestWithSession } from '@web/features/auth/api/api-client';

import type {
  CreateFlightPlanTemplateInput,
  FlightPlanTemplateDiscoveryFilter,
  FlightPlanTemplate,
  FlightPlanTemplateListPage,
  FlightPlanTemplatePrivateListFilter,
  UpdateFlightPlanTemplateInput,
  UseFlightPlanTemplateInput,
  UseFlightPlanTemplateResponse,
} from '../types';

export const flightPlanTemplateQueryKeys = {
  all: ['flight-plan-templates'] as const,
  detail: (id: string) => ['flight-plan-templates', id] as const,
  mine: (filter: FlightPlanTemplatePrivateListFilter) =>
    ['flight-plan-templates', 'mine', filter] as const,
  public: (filter: FlightPlanTemplateDiscoveryFilter) =>
    ['flight-plan-templates', 'public', filter] as const,
};

function setOptionalNumber(query: URLSearchParams, key: string, value?: number): void {
  if (value !== undefined) query.set(key, String(value));
}

function publicListPath(filter: FlightPlanTemplateDiscoveryFilter): string {
  const query = new URLSearchParams({
    page: String(filter.page),
    pageSize: String(filter.pageSize),
    sort: filter.sort,
  });
  if (filter.q !== undefined && filter.q.trim().length > 0) query.set('q', filter.q.trim());
  if (filter.category !== undefined) query.set('category', filter.category);
  setOptionalNumber(query, 'minDistanceMeters', filter.minDistanceMeters);
  setOptionalNumber(query, 'maxDistanceMeters', filter.maxDistanceMeters);
  setOptionalNumber(query, 'minDurationSeconds', filter.minDurationSeconds);
  setOptionalNumber(query, 'maxDurationSeconds', filter.maxDurationSeconds);
  return `/flight-plan-templates?${query.toString()}`;
}

function privateListPath(filter: FlightPlanTemplatePrivateListFilter): string {
  const query = new URLSearchParams({
    page: String(filter.page),
    pageSize: String(filter.pageSize),
  });
  if (filter.search !== undefined && filter.search.trim().length > 0) {
    query.set('search', filter.search.trim());
  }
  return `/flight-plan-templates/mine?${query.toString()}`;
}

export function getPublicFlightPlanTemplates(
  request: RequestWithSession,
  filter: FlightPlanTemplateDiscoveryFilter,
  signal?: AbortSignal,
): Promise<FlightPlanTemplateListPage> {
  return request<FlightPlanTemplateListPage>(
    publicListPath(filter),
    signal === undefined ? undefined : { signal },
  );
}

export function getMyFlightPlanTemplates(
  request: RequestWithSession,
  filter: FlightPlanTemplatePrivateListFilter,
  signal?: AbortSignal,
): Promise<FlightPlanTemplateListPage> {
  return request<FlightPlanTemplateListPage>(
    privateListPath(filter),
    signal === undefined ? undefined : { signal },
  );
}

export function getFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplate> {
  return request<FlightPlanTemplate>(`/flight-plan-templates/${id}`);
}

export function createFlightPlanTemplate(
  request: RequestWithSession,
  input: CreateFlightPlanTemplateInput,
): Promise<FlightPlanTemplate> {
  return request<FlightPlanTemplate>('/flight-plan-templates', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function updateFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
  input: UpdateFlightPlanTemplateInput,
): Promise<FlightPlanTemplate> {
  return request<FlightPlanTemplate>(`/flight-plan-templates/${id}`, {
    method: 'PATCH',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function deleteFlightPlanTemplate(request: RequestWithSession, id: string): Promise<void> {
  return request<void>(`/flight-plan-templates/${id}`, { method: 'DELETE' });
}

function transitionFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
  action: 'archive' | 'publish' | 'unpublish',
): Promise<FlightPlanTemplate> {
  return request<FlightPlanTemplate>(`/flight-plan-templates/${id}/${action}`, {
    method: 'POST',
  });
}

export function publishFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplate> {
  return transitionFlightPlanTemplate(request, id, 'publish');
}

export function unpublishFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplate> {
  return transitionFlightPlanTemplate(request, id, 'unpublish');
}

export function archiveFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplate> {
  return transitionFlightPlanTemplate(request, id, 'archive');
}

export function createFlightPlanFromTemplate(
  request: RequestWithSession,
  id: string,
  input: UseFlightPlanTemplateInput,
): Promise<UseFlightPlanTemplateResponse> {
  return request<UseFlightPlanTemplateResponse>(`/flight-plan-templates/${id}/use`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}
