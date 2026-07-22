import { describe, expect, it } from 'vitest';

import { immutableRetryRuleConfig } from '@api/modules/analyses/analysis-snapshot.service';
import {
  SafetyRuleSnapshotHashMismatchException,
  SafetyRuleSnapshotMissingException,
} from '@api/modules/analyses/analysis.exceptions';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

function analysis(
  overrides: Partial<
    Pick<FlightAnalysis, 'inputSnapshot' | 'ruleVersion' | 'safetyRuleSetHash' | 'safetyRuleSetId'>
  > = {},
) {
  return {
    inputSnapshot: {
      analysisConfig: {
        ruleSetHash: 'a'.repeat(64),
        ruleSetId: '7',
        ruleVersion: 'mvp-v2',
        version: 'mvp-v1',
      },
    },
    ruleVersion: 'mvp-v2',
    safetyRuleSetHash: 'a'.repeat(64),
    safetyRuleSetId: '7',
    ...overrides,
  } as Pick<
    FlightAnalysis,
    'inputSnapshot' | 'ruleVersion' | 'safetyRuleSetHash' | 'safetyRuleSetId'
  >;
}

describe('analysis safety rule snapshot immutability', () => {
  it('returns the exact stored config for retry without resolving a current version', () => {
    const value = analysis();
    expect(immutableRetryRuleConfig(value)).toBe(value.inputSnapshot.analysisConfig);
  });

  it('fails closed when the original rule snapshot reference is missing', () => {
    expect(() =>
      immutableRetryRuleConfig(
        analysis({
          inputSnapshot: {
            analysisConfig: { ruleVersion: 'mvp-v2', version: 'mvp-v1' },
          } as FlightAnalysis['inputSnapshot'],
        }),
      ),
    ).toThrow(SafetyRuleSnapshotMissingException);
  });

  it('fails closed when persisted analysis provenance and snapshot hash differ', () => {
    expect(() => immutableRetryRuleConfig(analysis({ safetyRuleSetHash: 'b'.repeat(64) }))).toThrow(
      SafetyRuleSnapshotHashMismatchException,
    );
  });
});
