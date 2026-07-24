import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const FLIGHT_LOG_PROCESSING_QUEUE_NAME = 'flight-log-processing';
export const FLIGHT_LOG_PROCESSING_JOB_NAME = 'parse-normalize-flight-log';
export const FLIGHT_LOG_PROCESSING_VERSION = 'flight-log-processing-mvp-v1';
export const FLIGHT_LOG_PROCESSING_JOB_ATTEMPTS = 3;
export const FLIGHT_LOG_PROCESSING_JOB_BACKOFF_DELAY_MS = 1_000;

export const flightLogProcessingConfig = registerAs('flightLogProcessing', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    workerConcurrency: environment.FLIGHT_LOG_PROCESSING_WORKER_CONCURRENCY,
    attempts: environment.FLIGHT_LOG_PROCESSING_MAX_ATTEMPTS,
    backoffMs: environment.FLIGHT_LOG_PROCESSING_BACKOFF_MS,
    timeoutMs: environment.FLIGHT_LOG_PROCESSING_TIMEOUT_MS,
    completedRetentionCount: environment.JOB_RETENTION_COMPLETED_COUNT,
    failedRetentionCount: environment.JOB_RETENTION_FAILED_COUNT,
    workerEnabled:
      environment.FLIGHT_LOG_PROCESSING_WORKER_ENABLED ?? environment.NODE_ENV !== 'test',
  } as const;
});
