import { describe, expect, it } from 'vitest';

import { isTerminalAnalysisStatus } from '@api/common/analysis-events/analysis-event.contract';
import {
  createAnalysisJobId,
  createAnalysisRetryIdempotencyKey,
} from '@api/modules/analyses/analysis-job.contract';

describe('analysis streaming and retry contracts', () => {
  it('treats completed and failed analyses as terminal stream states', () => {
    expect(isTerminalAnalysisStatus('COMPLETED')).toBe(true);
    expect(isTerminalAnalysisStatus('FAILED')).toBe(true);
    expect(isTerminalAnalysisStatus('RUNNING')).toBe(false);
  });

  it('creates deterministic and distinct explicit retry identities', () => {
    const first = createAnalysisRetryIdempotencyKey({ attemptNumber: 2, retryOfAnalysisId: '41' });
    expect(first).toBe(
      createAnalysisRetryIdempotencyKey({ attemptNumber: 2, retryOfAnalysisId: '41' }),
    );
    expect(first).not.toBe(
      createAnalysisRetryIdempotencyKey({ attemptNumber: 3, retryOfAnalysisId: '41' }),
    );
  });

  it('keeps BullMQ job IDs stable for one immutable input and distinct across database lifetimes', () => {
    const firstHash = 'a'.repeat(64);
    const secondHash = 'b'.repeat(64);

    expect(createAnalysisJobId('5', firstHash)).toBe(createAnalysisJobId('5', firstHash));
    expect(createAnalysisJobId('5', firstHash)).not.toBe(createAnalysisJobId('5', secondHash));
    expect(createAnalysisJobId('5', firstHash)).toHaveLength(43);
  });
});
