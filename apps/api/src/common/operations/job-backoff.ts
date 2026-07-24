import { createHash } from 'node:crypto';

export const SKYROUTE_JOB_BACKOFF_TYPE = 'skyroute-exponential-jitter';

export function jobBackoffStrategy(
  attemptsMade: number,
  type?: string,
  _error?: Error,
  job?: Readonly<{ id?: string }>,
): number {
  if (type !== SKYROUTE_JOB_BACKOFF_TYPE) return -1;
  const baseDelay =
    typeof job === 'object' &&
    job !== null &&
    'opts' in job &&
    typeof job.opts === 'object' &&
    job.opts !== null &&
    'backoff' in job.opts &&
    typeof job.opts.backoff === 'object' &&
    job.opts.backoff !== null &&
    'delay' in job.opts.backoff &&
    typeof job.opts.backoff.delay === 'number'
      ? job.opts.backoff.delay
      : 1_000;
  const digest = createHash('sha256')
    .update(`${job?.id ?? 'unknown'}|${attemptsMade}`)
    .digest();
  const jitterRatio = 0.75 + (digest.readUInt16BE(0) / 65_535) * 0.5;
  return Math.round(Math.min(60_000, baseDelay * 2 ** Math.max(0, attemptsMade - 1)) * jitterRatio);
}

export async function withJobTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('JOB_EXECUTION_TIMEOUT')), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}
