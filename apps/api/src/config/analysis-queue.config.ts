import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const ANALYSIS_QUEUE_NAME = 'flight-analysis';
export const ANALYSIS_JOB_NAME = 'execute-foundation-v1';
export const ANALYSIS_JOB_CONTRACT_VERSION = 'mvp-v1';
export const ANALYSIS_JOB_ATTEMPTS = 2;
export const ANALYSIS_JOB_BACKOFF_DELAY_MS = 1_000;

export const analysisQueueConfig = registerAs('analysisQueue', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    prefix: environment.ANALYSIS_QUEUE_PREFIX,
    workerConcurrency: environment.ANALYSIS_WORKER_CONCURRENCY,
    workerEnabled: environment.ANALYSIS_WORKER_ENABLED ?? environment.NODE_ENV !== 'test',
  } as const;
});
