import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const runtimeOperationsConfig = registerAs('runtimeOperations', () => {
  const environment = parseApplicationEnvironment(process.env);
  return {
    analysisJob: {
      attempts: environment.ANALYSIS_JOB_MAX_ATTEMPTS,
      backoffMs: environment.ANALYSIS_JOB_BACKOFF_MS,
      timeoutMs: environment.ANALYSIS_JOB_TIMEOUT_MS,
    },
    flightLogProcessingJob: {
      attempts: environment.FLIGHT_LOG_PROCESSING_MAX_ATTEMPTS,
      backoffMs: environment.FLIGHT_LOG_PROCESSING_BACKOFF_MS,
      timeoutMs: environment.FLIGHT_LOG_PROCESSING_TIMEOUT_MS,
    },
    provider: {
      baseDelayMs: environment.PROVIDER_RETRY_BASE_DELAY_MS,
      maxAttempts: environment.PROVIDER_MAX_ATTEMPTS,
      maxDelayMs: environment.PROVIDER_RETRY_MAX_DELAY_MS,
      totalBudgetMs: environment.PROVIDER_TOTAL_BUDGET_MS,
    },
    queue: {
      backlogCritical: environment.OPERATIONS_QUEUE_BACKLOG_CRITICAL,
      backlogWarning: environment.OPERATIONS_QUEUE_BACKLOG_WARNING,
      completedRetentionCount: environment.JOB_RETENTION_COMPLETED_COUNT,
      failedRetentionCount: environment.JOB_RETENTION_FAILED_COUNT,
    },
  } as const;
});
