import { JSON_REQUEST_HEADERS, type RequestWithSession } from '@web/features/auth/api/api-client';

import type {
  CreateFlightPlanTemplateInput,
  CreateFlightPlanTemplateVersionInput,
  FlightPlanTemplateDiscoveryFilter,
  FlightPlanTemplate,
  FlightPlanTemplateResponse,
  FlightPlanTemplateListPage,
  FlightPlanTemplatePrivateListFilter,
  FlightPlanTemplateVersion,
  FlightPlanTemplateVersionListItem,
  SavedFlightPlanTemplateListPage,
  UsedFlightPlanTemplateListPage,
  UpdateFlightPlanTemplateInput,
  UseFlightPlanTemplateInput,
  UseFlightPlanTemplateResponse,
  UpdateFlightPlanTemplateWaypointPoiInput,
  FlightPlanTemplateMedia,
  UpdateFlightPlanTemplateMediaInput,
  PutFlightPlanTemplateRatingInput,
  FlightPlanTemplateRatingMutationResponse,
  FlightPlanTemplateReviewListPage,
  FlightPlanTemplateReviewSort,
  FlightPlanTemplateReportInput,
} from '../types';

export const flightPlanTemplateQueryKeys = {
  all: ['flight-plan-templates'] as const,
  details: ['flight-plan-templates', 'detail'] as const,
  lists: ['flight-plan-templates', 'list'] as const,
  versionsAll: ['flight-plan-templates', 'versions'] as const,
  mineAll: ['flight-plan-templates', 'list', 'mine'] as const,
  publicAll: ['flight-plan-templates', 'list', 'public'] as const,
  savedAll: ['flight-plan-templates', 'list', 'saved'] as const,
  usedAll: ['flight-plan-templates', 'list', 'used'] as const,
  reviewsAll: ['flight-plan-templates', 'reviews'] as const,
  detail: (id: string) => ['flight-plan-templates', 'detail', id] as const,
  version: (id: string, versionId: string) =>
    ['flight-plan-templates', 'versions', id, versionId] as const,
  versions: (id: string) => ['flight-plan-templates', 'versions', id] as const,
  mine: (filter: FlightPlanTemplatePrivateListFilter) =>
    ['flight-plan-templates', 'list', 'mine', filter] as const,
  public: (filter: FlightPlanTemplateDiscoveryFilter) =>
    ['flight-plan-templates', 'list', 'public', filter] as const,
  saved: (filter: FlightPlanTemplatePrivateListFilter) =>
    ['flight-plan-templates', 'list', 'saved', filter] as const,
  used: (filter: FlightPlanTemplatePrivateListFilter) =>
    ['flight-plan-templates', 'list', 'used', filter] as const,
  reviews: (
    id: string,
    filter: Readonly<{ page: number; pageSize: number; sort: FlightPlanTemplateReviewSort }>,
  ) => ['flight-plan-templates', 'reviews', id, filter] as const,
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

function libraryListPath(
  view: 'saved' | 'used',
  filter: FlightPlanTemplatePrivateListFilter,
): string {
  return privateListPath(filter).replace('/mine?', `/${view}?`);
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

export function getSavedFlightPlanTemplates(
  request: RequestWithSession,
  filter: FlightPlanTemplatePrivateListFilter,
  signal?: AbortSignal,
): Promise<SavedFlightPlanTemplateListPage> {
  return request<SavedFlightPlanTemplateListPage>(
    libraryListPath('saved', filter),
    signal === undefined ? undefined : { signal },
  );
}

export function getUsedFlightPlanTemplates(
  request: RequestWithSession,
  filter: FlightPlanTemplatePrivateListFilter,
  signal?: AbortSignal,
): Promise<UsedFlightPlanTemplateListPage> {
  return request<UsedFlightPlanTemplateListPage>(
    libraryListPath('used', filter),
    signal === undefined ? undefined : { signal },
  );
}

export function getFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
  signal?: AbortSignal,
): Promise<FlightPlanTemplate> {
  return request<FlightPlanTemplate>(
    `/flight-plan-templates/${id}`,
    signal === undefined ? undefined : { signal },
  );
}

export function createFlightPlanTemplate(
  request: RequestWithSession,
  input: CreateFlightPlanTemplateInput,
): Promise<FlightPlanTemplateResponse> {
  return request<FlightPlanTemplateResponse>('/flight-plan-templates', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function updateFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
  input: UpdateFlightPlanTemplateInput,
): Promise<FlightPlanTemplateResponse> {
  return request<FlightPlanTemplateResponse>(`/flight-plan-templates/${id}`, {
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
): Promise<FlightPlanTemplateResponse> {
  return request<FlightPlanTemplateResponse>(`/flight-plan-templates/${id}/${action}`, {
    method: 'POST',
  });
}

export function publishFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplateResponse> {
  return transitionFlightPlanTemplate(request, id, 'publish');
}

export function unpublishFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplateResponse> {
  return transitionFlightPlanTemplate(request, id, 'unpublish');
}

export function archiveFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<FlightPlanTemplateResponse> {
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

export function saveFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<Readonly<{ saved: true }>> {
  return request<Readonly<{ saved: true }>>(`/flight-plan-templates/${id}/save`, {
    method: 'PUT',
  });
}

export function unsaveFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
): Promise<Readonly<{ saved: false }>> {
  return request<Readonly<{ saved: false }>>(`/flight-plan-templates/${id}/save`, {
    method: 'DELETE',
  });
}

export function putFlightPlanTemplateRating(
  request: RequestWithSession,
  id: string,
  input: PutFlightPlanTemplateRatingInput,
): Promise<FlightPlanTemplateRatingMutationResponse> {
  return request<FlightPlanTemplateRatingMutationResponse>(`/flight-plan-templates/${id}/rating`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'PUT',
  });
}

export function removeFlightPlanTemplateRating(
  request: RequestWithSession,
  id: string,
): Promise<void> {
  return request<void>(`/flight-plan-templates/${id}/rating`, { method: 'DELETE' });
}

export function getFlightPlanTemplateReviews(
  request: RequestWithSession,
  id: string,
  filter: Readonly<{ page: number; pageSize: number; sort: FlightPlanTemplateReviewSort }>,
  signal?: AbortSignal,
): Promise<FlightPlanTemplateReviewListPage> {
  const query = new URLSearchParams({
    page: String(filter.page),
    pageSize: String(filter.pageSize),
    sort: filter.sort,
  });
  return request<FlightPlanTemplateReviewListPage>(
    `/flight-plan-templates/${id}/reviews?${query.toString()}`,
    signal === undefined ? undefined : { signal },
  );
}

export function removeFlightPlanTemplateReview(
  request: RequestWithSession,
  id: string,
): Promise<void> {
  return request<void>(`/flight-plan-templates/${id}/review`, { method: 'DELETE' });
}

export function reportFlightPlanTemplate(
  request: RequestWithSession,
  id: string,
  input: FlightPlanTemplateReportInput,
): Promise<Readonly<{ id: string; status: 'OPEN'; createdAt: string }>> {
  return request(`/flight-plan-templates/${id}/reports`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function reportFlightPlanTemplateReview(
  request: RequestWithSession,
  templateId: string,
  reviewId: string,
  input: FlightPlanTemplateReportInput,
): Promise<Readonly<{ id: string; status: 'OPEN'; createdAt: string }>> {
  return request(`/flight-plan-templates/${templateId}/reviews/${reviewId}/reports`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function getFlightPlanTemplateVersions(
  request: RequestWithSession,
  id: string,
): Promise<readonly FlightPlanTemplateVersionListItem[]> {
  return request<readonly FlightPlanTemplateVersionListItem[]>(
    `/flight-plan-templates/${id}/versions`,
  );
}

export function getFlightPlanTemplateVersion(
  request: RequestWithSession,
  id: string,
  versionId: string,
): Promise<FlightPlanTemplateVersion> {
  return request<FlightPlanTemplateVersion>(`/flight-plan-templates/${id}/versions/${versionId}`);
}

export function createFlightPlanTemplateVersion(
  request: RequestWithSession,
  id: string,
  input: CreateFlightPlanTemplateVersionInput,
): Promise<FlightPlanTemplateVersion> {
  return request<FlightPlanTemplateVersion>(`/flight-plan-templates/${id}/versions`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function publishFlightPlanTemplateVersion(
  request: RequestWithSession,
  id: string,
  versionId: string,
): Promise<FlightPlanTemplateVersion> {
  return request<FlightPlanTemplateVersion>(
    `/flight-plan-templates/${id}/versions/${versionId}/publish`,
    { method: 'POST' },
  );
}

export function discardFlightPlanTemplateVersion(
  request: RequestWithSession,
  id: string,
  versionId: string,
): Promise<void> {
  return request<void>(`/flight-plan-templates/${id}/versions/${versionId}`, {
    method: 'DELETE',
  });
}

export function updateFlightPlanTemplateWaypointPoi(
  request: RequestWithSession,
  id: string,
  versionId: string,
  waypointId: string,
  input: UpdateFlightPlanTemplateWaypointPoiInput,
): Promise<FlightPlanTemplateVersion> {
  return request<FlightPlanTemplateVersion>(
    `/flight-plan-templates/${id}/versions/${versionId}/waypoints/${waypointId}/poi`,
    {
      body: JSON.stringify(input),
      headers: JSON_REQUEST_HEADERS,
      method: 'PATCH',
    },
  );
}

export function uploadFlightPlanTemplateMedia(
  request: RequestWithSession,
  id: string,
  input: Readonly<{ altText: string; caption?: string; file: File }>,
): Promise<FlightPlanTemplateMedia> {
  const body = new FormData();
  body.set('file', input.file);
  body.set('altText', input.altText);
  if (input.caption !== undefined) body.set('caption', input.caption);
  return request<FlightPlanTemplateMedia>(`/flight-plan-templates/${id}/media`, {
    body,
    method: 'POST',
  });
}

export function updateFlightPlanTemplateMedia(
  request: RequestWithSession,
  id: string,
  mediaId: string,
  input: UpdateFlightPlanTemplateMediaInput,
): Promise<FlightPlanTemplateMedia> {
  return request<FlightPlanTemplateMedia>(`/flight-plan-templates/${id}/media/${mediaId}`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'PATCH',
  });
}

export function setFlightPlanTemplateCover(
  request: RequestWithSession,
  id: string,
  mediaId: string,
): Promise<FlightPlanTemplateMedia> {
  return request<FlightPlanTemplateMedia>(`/flight-plan-templates/${id}/cover`, {
    body: JSON.stringify({ mediaId }),
    headers: JSON_REQUEST_HEADERS,
    method: 'PUT',
  });
}

export function reorderFlightPlanTemplateMedia(
  request: RequestWithSession,
  id: string,
  mediaIds: readonly string[],
): Promise<readonly FlightPlanTemplateMedia[]> {
  return request<readonly FlightPlanTemplateMedia[]>(`/flight-plan-templates/${id}/media/order`, {
    body: JSON.stringify({ mediaIds }),
    headers: JSON_REQUEST_HEADERS,
    method: 'PUT',
  });
}

export function removeFlightPlanTemplateMedia(
  request: RequestWithSession,
  id: string,
  mediaId: string,
): Promise<void> {
  return request<void>(`/flight-plan-templates/${id}/media/${mediaId}`, { method: 'DELETE' });
}
