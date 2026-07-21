import { describe, expect, it } from 'vitest';

import { isEligibleForAutomaticModelCalibration } from '@api/modules/flight-logs/flight-log-governance.policy';

describe('flight log governance policy', () => {
  it('never makes manual flight logs an automatic model-calibration input', () => {
    expect(isEligibleForAutomaticModelCalibration()).toBe(false);
  });
});
