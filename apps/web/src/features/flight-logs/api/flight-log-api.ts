import { JSON_REQUEST_HEADERS } from '@web/features/auth/api/api-client';
import type { RequestWithSession } from '@web/features/auth/api/api-client';

import type {
  CsvSchema,
  FlightLogAnalysisOptions,
  FlightLog,
  FlightLogDetail,
  FlightLogListFilter,
  FlightLogListResponse,
  ManualFlightLogInput,
  FlightLogScanStatus,
} from '../types';

export const flightLogQueryKeys = {
  all: ['flight-logs'] as const,
  detail: (id: string) => ['flight-logs', 'detail', id] as const,
  analysisOptions: (flightPlanId: string) =>
    ['flight-logs', 'analysis-options', flightPlanId] as const,
  list: (filter: FlightLogListFilter) => ['flight-logs', 'list', filter] as const,
  lists: ['flight-logs', 'list'] as const,
  schema: ['flight-logs', 'csv-schema'] as const,
};

function listPath(filter: FlightLogListFilter): string {
  const query = new URLSearchParams({
    page: String(filter.page),
    pageSize: String(filter.pageSize),
  });
  for (const [key, value] of Object.entries(filter)) {
    if (key === 'page' || key === 'pageSize' || value === undefined || value === '') continue;
    query.set(key, String(value));
  }
  return `/flight-logs?${query.toString()}`;
}

export function getFlightLogs(
  request: RequestWithSession,
  filter: FlightLogListFilter,
  signal?: AbortSignal,
): Promise<FlightLogListResponse> {
  return request<FlightLogListResponse>(
    listPath(filter),
    signal === undefined ? undefined : { signal },
  );
}

export function getFlightLog(
  request: RequestWithSession,
  id: string,
  signal?: AbortSignal,
): Promise<FlightLogDetail> {
  return request<FlightLogDetail>(
    `/flight-logs/${id}`,
    signal === undefined ? undefined : { signal },
  );
}

export function getFlightLogCsvSchema(request: RequestWithSession): Promise<CsvSchema> {
  return request<CsvSchema>('/flight-logs/csv-schema');
}

export function createManualFlightLog(
  request: RequestWithSession,
  input: ManualFlightLogInput,
): Promise<FlightLog> {
  return request<FlightLog>('/flight-logs', {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function getFlightLogAnalysisOptions(
  request: RequestWithSession,
  flightPlanId: string,
  signal?: AbortSignal,
): Promise<FlightLogAnalysisOptions> {
  return request<FlightLogAnalysisOptions>(
    `/flight-plans/${flightPlanId}/analyses/options`,
    signal === undefined ? undefined : { signal },
  );
}

export function updateFlightLogMapping(
  request: RequestWithSession,
  id: string,
  input: Readonly<{ analysisId: string | null; flightPlanId: string }>,
): Promise<FlightLog> {
  return request<FlightLog>(`/flight-logs/${id}`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'PATCH',
  });
}

export function uploadFlightLogCsv(
  request: RequestWithSession,
  input: Readonly<{
    analysisId?: string;
    file: File;
    flightPlanId: string;
    notes?: string;
    schemaVersion: string;
    title?: string;
  }>,
): Promise<
  Readonly<{
    flightLogId: string;
    nextStep: 'SECURITY_SCAN_PENDING';
    scan: Readonly<{ status: FlightLogScanStatus }>;
    sourceFileId: string;
    statusUrl: string;
  }>
> {
  const form = new FormData();
  form.set('file', input.file);
  form.set('flightPlanId', input.flightPlanId);
  form.set('schemaVersion', input.schemaVersion);
  if (input.analysisId !== undefined) form.set('analysisId', input.analysisId);
  if (input.notes !== undefined) form.set('notes', input.notes);
  if (input.title !== undefined) form.set('title', input.title);
  return request('/flight-logs/upload', {
    body: form,
    method: 'POST',
  });
}

export function confirmFlightLog(request: RequestWithSession, id: string): Promise<FlightLog> {
  return request<FlightLog>(`/flight-logs/${id}/confirm`, { method: 'POST' });
}

export function markFlightLogInvalid(
  request: RequestWithSession,
  id: string,
  input: Readonly<{
    notes?: string;
    reasonCode: 'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE';
  }>,
): Promise<FlightLog> {
  return request<FlightLog>(`/flight-logs/${id}/mark-invalid`, {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}
