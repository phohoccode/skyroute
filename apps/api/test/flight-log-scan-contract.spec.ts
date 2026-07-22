import { describe, expect, it } from 'vitest';

import {
  flightLogScanJobId,
  objectKeyHash,
} from '@api/modules/flight-logs/security/flight-log-scan.contract';

describe('Flight Log scan job contract', () => {
  it('uses a deterministic BullMQ-safe job id without object keys or credentials', () => {
    const id = flightLogScanJobId('22', 'a'.repeat(64));
    expect(id).toBe(flightLogScanJobId('22', 'a'.repeat(64)));
    expect(id).not.toContain(':');
    expect(id).not.toContain('quarantine/');
    expect(id).not.toContain('secret');
  });

  it('represents storage keys only through a stable SHA-256 hash in queue/log metadata', () => {
    const hash = objectKeyHash('quarantine/11/22/private/flight-log.csv');
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain('quarantine');
  });
});
