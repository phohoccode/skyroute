import { describe, expect, it } from 'vitest';

import {
  calculateSafetyConfidence,
  calculateSafetyScore,
  resolveSafetyStatus,
  type ConfidenceSummary,
  type ScoringPenalty,
} from '@api/modules/safety-rules/safety-scoring.policy';

function penalty(overrides: Partial<ScoringPenalty> = {}): ScoringPenalty {
  return {
    category: 'WEATHER',
    evaluationOrder: 1,
    penaltyKey: 'weather-1',
    points: 10,
    ruleCode: 'SAFETY_WEATHER_TEST',
    ...overrides,
  };
}

function highConfidence(): ConfidenceSummary {
  return {
    components: { battery: 100, rules: 100, terrain: 100, weather: 100 },
    level: 'HIGH',
    reasons: ['SAFETY_EVIDENCE_COMPLETE', 'SAFETY_RULE_SET_VERIFIED'],
    score: 100,
  };
}

describe('safety scoring policy', () => {
  it('caps category penalties and clamps the final score without allowing a negative score', () => {
    const score = calculateSafetyScore([
      penalty({ penaltyKey: 'a', points: 90 }),
      penalty({ penaltyKey: 'b', points: 90 }),
      penalty({ category: 'TERRAIN', penaltyKey: 'c', points: 90 }),
    ]);

    expect(score.categoryTotals.WEATHER).toBe(35);
    expect(score.categoryTotals.TERRAIN).toBe(30);
    expect(score.finalScore).toBe(35);
    expect(score.cappedCategories).toEqual(['TERRAIN', 'WEATHER']);
  });

  it('uses the immutable rule-set policy passed by the analysis snapshot', () => {
    const policy = {
      baseScore: 90,
      categoryCaps: {
        BATTERY: 15,
        DATA_QUALITY: 15,
        RESTRICTED_ZONE: 35,
        SYSTEM: 15,
        TERRAIN: 30,
        WEATHER: 5,
      },
      minimumConfidence: 90,
      minimumScore: 88,
    } as const;
    const score = calculateSafetyScore([penalty({ points: 20 })], policy, 'custom-v1');
    expect(score).toMatchObject({ finalScore: 85, formulaVersion: 'custom-v1' });
    expect(
      resolveSafetyStatus(
        {
          confidence: { ...highConfidence(), score: 89 },
          hasBlockers: false,
          penalties: [],
          requiredProvidersPresent: true,
          score: calculateSafetyScore([], policy),
          unresolvedCount: 0,
        },
        policy,
      ).status,
    ).toBe('WARNING');
  });

  it('keeps a blocker BLOCKED even with a score of 100 and high confidence', () => {
    const score = calculateSafetyScore([]);
    expect(
      resolveSafetyStatus({
        confidence: highConfidence(),
        hasBlockers: true,
        penalties: [],
        requiredProvidersPresent: true,
        score,
        unresolvedCount: 0,
      }),
    ).toEqual({ reasons: ['HARD_RULE_BLOCKER_PRESENT'], status: 'BLOCKED' });
  });

  it('keeps a no-blocker result in WARNING for score, penalty, or confidence concerns', () => {
    const lowScore = calculateSafetyScore([penalty({ points: 40 })]);
    expect(
      resolveSafetyStatus({
        confidence: highConfidence(),
        hasBlockers: false,
        penalties: [penalty({ points: 40 })],
        requiredProvidersPresent: true,
        score: lowScore,
        unresolvedCount: 0,
      }).status,
    ).toBe('WARNING');
    const score = calculateSafetyScore([]);
    expect(
      resolveSafetyStatus({
        confidence: { ...highConfidence(), level: 'LOW', score: 40 },
        hasBlockers: false,
        penalties: [],
        requiredProvidersPresent: true,
        score,
        unresolvedCount: 0,
      }).status,
    ).toBe('WARNING');
  });

  it('returns READY_CANDIDATE only when clean inputs meet both independent thresholds', () => {
    expect(
      resolveSafetyStatus({
        confidence: highConfidence(),
        hasBlockers: false,
        penalties: [],
        requiredProvidersPresent: true,
        score: calculateSafetyScore([]),
        unresolvedCount: 0,
      }).status,
    ).toBe('READY_CANDIDATE');
  });

  it('calculates confidence from evidence and provider quality, not the safety score', () => {
    const lowConfidence = calculateSafetyConfidence({
      batteryConfidence: 40,
      hasCompleteRuleEvidence: true,
      providerStates: [
        {
          confidence: 30,
          current: false,
          present: true,
          provider: 'WEATHER',
          qualityWarning: true,
        },
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'TERRAIN',
          qualityWarning: false,
        },
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'RESTRICTED_ZONES',
          qualityWarning: false,
        },
      ],
      unresolvedCount: 0,
    });
    const supportedDangerous = calculateSafetyConfidence({
      batteryConfidence: 100,
      hasCompleteRuleEvidence: true,
      providerStates: [
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'WEATHER',
          qualityWarning: false,
        },
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'TERRAIN',
          qualityWarning: false,
        },
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'RESTRICTED_ZONES',
          qualityWarning: false,
        },
      ],
      unresolvedCount: 0,
    });

    expect(lowConfidence.score).toBeLessThan(80);
    expect(supportedDangerous).toMatchObject({ level: 'HIGH', score: 100 });
    expect(calculateSafetyScore([penalty({ points: 35 })]).finalScore).toBe(65);
  });

  it('makes confidence unavailable for unresolved hard-rule evidence without inventing a zero score', () => {
    expect(
      calculateSafetyConfidence({
        batteryConfidence: 100,
        hasCompleteRuleEvidence: false,
        providerStates: [],
        unresolvedCount: 1,
      }),
    ).toEqual({
      components: { rules: 0 },
      level: 'UNAVAILABLE',
      reasons: ['SAFETY_RULE_RESULT_UNRESOLVED'],
      score: null,
    });
  });
});
