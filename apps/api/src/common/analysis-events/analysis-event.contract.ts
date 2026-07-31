export type AnalysisEventType =
  | 'analysis.snapshot'
  | 'analysis.progress'
  | 'analysis.completed'
  | 'analysis.failed'
  | 'analysis.outdated';

export type AnalysisEventPayload = Readonly<{
  analysisId: string;
  completedAt: string | null;
  createdAt: string;
  failure: Readonly<{
    code: string;
    message: string;
    retryable: boolean;
    stage: string;
  }> | null;
  flightPlanId: string;
  inputHashPrefix: string;
  lifecycleVersion: number;
  outdated: boolean;
  progressPercent: number;
  progressStage: string;
  routeVersion: number;
  status: string;
  updatedAt: string;
}>;

export type PublishedAnalysisEvent = Readonly<{
  payload: AnalysisEventPayload;
  type: AnalysisEventType;
}>;

export function isTerminalAnalysisStatus(status: string): boolean {
  return status === 'COMPLETED' || status === 'FAILED';
}
