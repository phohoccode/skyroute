import { describe, expect, it } from 'vitest';

import { isTerminalAnalysisStatus } from '@api/common/analysis-events/analysis-event.contract';
import { createAnalysisRetryIdempotencyKey } from '@api/modules/analyses/analysis-job.contract';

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
});
