import type { FlightAnalysis } from '../entities/flight-analysis.entity';

export type AnalysisSubmissionResponse = Readonly<{
  createdAt: string;
  flightPlanId: string;
  id: string;
  inputHash: string;
  progressPercent: number;
  progressStage: string;
  routeVersion: number;
  status: string;
}>;

export function toAnalysisSubmissionResponse(analysis: FlightAnalysis): AnalysisSubmissionResponse {
  return {
    createdAt: analysis.createdAt.toISOString(),
    flightPlanId: analysis.flightPlanId,
    id: analysis.id,
    inputHash: analysis.inputHash,
    progressPercent: analysis.progressPercent,
    progressStage: analysis.progressStage,
    routeVersion: analysis.routeVersion,
    status: analysis.status,
  };
}
