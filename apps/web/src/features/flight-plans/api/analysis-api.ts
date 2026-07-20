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

export type RestrictedZoneAnalysisZone = Readonly<{
  affectedSegmentIndexes: readonly number[];
  dataQuality: 'DEMO' | 'UNKNOWN';
  description: string | null;
  findings: readonly Readonly<{
    code: string;
    distanceMeters: number | null;
    isBlocker: boolean;
    key: string;
    location: Readonly<{ latitude: number; longitude: number }> | null;
    recommendation: string | null;
    relationship: 'INTERSECTION' | 'PROXIMITY';
    segment: Readonly<{
      fromWaypointOrder: number;
      fromWaypointType: string;
      index: number;
      isReturnHome: boolean;
      toWaypointOrder: number;
      toWaypointType: string;
    }> | null;
    severity: string;
  }>[];
  freshness: Readonly<{ fetchedAt: string; importedAt: string; sourceIssuedAt: string | null }>;
  geometry: Readonly<{
    coordinates: readonly (readonly (readonly (readonly [number, number])[])[])[];
    type: 'MultiPolygon';
  }>;
  id: string;
  name: string;
  severity: string;
  source: Readonly<{ name: string; reference: string | null; version: number; zoneId: string }>;
  type: 'PROHIBITED' | 'WARNING';
  validity: Readonly<{ from: string; until: string | null }>;
}>;

export type RestrictedZoneAnalysis = Readonly<{
  analysisId: string;
  provider: Readonly<{
    freshness: 'FRESH' | 'STALE' | 'EXPIRED' | 'UNKNOWN' | null;
    state: 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
  }>;
  scheduledAt: string;
  zones: readonly RestrictedZoneAnalysisZone[];
}>;

export function getAnalysis(request: RequestWithSession, id: string): Promise<AnalysisState> {
  return request<AnalysisState>(`/analyses/${id}`);
}

export function getRestrictedZones(
  request: RequestWithSession,
  id: string,
): Promise<RestrictedZoneAnalysis> {
  return request<RestrictedZoneAnalysis>(`/analyses/${id}/restricted-zones`);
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
