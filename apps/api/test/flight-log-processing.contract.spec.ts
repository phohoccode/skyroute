import { describe, expect, it } from 'vitest';

import { flightLogProcessingJobId } from '@api/modules/flight-logs/flight-log-processing.contract';

describe('Flight Log processing job contract', () => {
  it('creates a deterministic BullMQ-safe job id', () => {
    const jobId = flightLogProcessingJobId('123', 4);

    expect(jobId).toBe(flightLogProcessingJobId('123', 4));
    expect(jobId).not.toContain(':');
    expect(jobId).toContain('revision-4');
  });
});
