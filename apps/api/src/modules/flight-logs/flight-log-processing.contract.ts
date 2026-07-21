import { FLIGHT_LOG_PROCESSING_VERSION } from '@api/config/flight-log-processing.config';

export const FLIGHT_LOG_PROCESSING_JOB_CONTRACT_VERSION = 'flight-log-processing-job-mvp-v1';
export const FLIGHT_LOG_NORMALIZATION_VERSION = 'flight-log-normalization-mvp-v1';

export type FlightLogProcessingJobPayload = Readonly<{
  contractVersion: typeof FLIGHT_LOG_PROCESSING_JOB_CONTRACT_VERSION;
  correlationId: string | null;
  expectedRevision: number;
  flightLogId: string;
  ownerId: string;
  processingVersion: typeof FLIGHT_LOG_PROCESSING_VERSION;
  schemaVersion: string;
  sourceFileId: string;
}>;

export function flightLogProcessingJobId(flightLogId: string, revision: number): string {
  // BullMQ reserves ':' for its internal Redis key layout.
  return `flight-log-${flightLogId}-revision-${revision}-process-${FLIGHT_LOG_PROCESSING_VERSION}`;
}
