import {
  ANALYSIS_JOB_CONTRACT_VERSION,
  ANALYSIS_JOB_NAME,
} from '@api/config/analysis-queue.config';

import { sha256CanonicalJson } from './canonical-json';

export { ANALYSIS_JOB_CONTRACT_VERSION, ANALYSIS_JOB_NAME };

export type AnalysisJobPayload = Readonly<{
  analysisId: string;
  bypassWeatherCache: boolean;
  contractVersion: typeof ANALYSIS_JOB_CONTRACT_VERSION;
  correlationId: string | null;
  flightPlanId: string;
  inputHash: string;
  ownerId: string;
  routeVersion: number;
}>;

export type AnalysisJobResult = Readonly<{
  analysisId: string;
  outcome: 'COMPLETED' | 'SKIPPED_TERMINAL';
}>;

export function createAnalysisIdempotencyKey(
  input: Readonly<{
    flightPlanId: string;
    inputHash: string;
    ownerId: string;
    ruleVersion: string;
  }>,
): string {
  return sha256CanonicalJson({
    contractVersion: ANALYSIS_JOB_CONTRACT_VERSION,
    flightPlanId: input.flightPlanId,
    inputHash: input.inputHash,
    ownerId: input.ownerId,
    ruleVersion: input.ruleVersion,
  });
}

export function createAnalysisJobId(analysisId: string, inputHash: string): string {
  return `analysis-${analysisId}-${inputHash.slice(0, 32)}`;
}

export function createAnalysisRetryIdempotencyKey(
  input: Readonly<{ attemptNumber: number; retryOfAnalysisId: string }>,
): string {
  return sha256CanonicalJson({
    attemptNumber: input.attemptNumber,
    contractVersion: ANALYSIS_JOB_CONTRACT_VERSION,
    retryOfAnalysisId: input.retryOfAnalysisId,
    type: 'explicit-retry',
  });
}
