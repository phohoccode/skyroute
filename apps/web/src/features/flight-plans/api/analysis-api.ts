import type { RequestWithSession } from '@web/features/drones/types';

export type AnalysisState = Readonly<{
  analysisId: string;
  completedAt: string | null;
  createdAt: string;
  failure: Readonly<{ code: string; message: string }> | null;
  flightPlanId: string;
  lifecycleVersion: number;
  outdated: boolean;
  progressPercent: number;
  progressStage: string;
  retryable?: boolean;
  routeVersion: number;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  updatedAt: string;
}>;

export type AnalysisSubmission = Readonly<{
  id: string;
  status: AnalysisState['status'];
}>;

export function getAnalysis(request: RequestWithSession, id: string): Promise<AnalysisState> {
  return request<AnalysisState>(`/analyses/${id}`);
}

export function submitAnalysis(
  request: RequestWithSession,
  flightPlanId: string,
  expectedRouteVersion: number,
): Promise<AnalysisSubmission> {
  return request<AnalysisSubmission>(`/flight-plans/${flightPlanId}/analyses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRouteVersion }),
  });
}

export function retryAnalysis(
  request: RequestWithSession,
  id: string,
): Promise<AnalysisSubmission> {
  return request<AnalysisSubmission>(`/analyses/${id}/retry`, { method: 'POST' });
}
