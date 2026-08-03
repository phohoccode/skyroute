import { describe, expect, it } from 'vitest';

import { SafetyRuleDraftValidator } from '@api/modules/safety-rules/safety-rule-draft-validator.service';
import {
  MVP_SCORING_SAFETY_RULE_SET,
  MVP_SAFETY_RULE_SET,
} from '@api/modules/safety-rules/safety-rule.seed';
import {
  SAFETY_CONFIDENCE_VERSION,
  SAFETY_SCORE_CONFIG,
  SAFETY_SCORE_FORMULA_VERSION,
  SAFETY_STATUS_POLICY,
  SAFETY_STATUS_POLICY_VERSION,
} from '@api/modules/safety-rules/safety-scoring.policy';
import type {
  SafetyPenaltyCondition,
  SafetyRuleDraftDefinition,
} from '@api/modules/safety-rules/safety-rule.types';

const validator = new SafetyRuleDraftValidator();
const context = { key: 'skyroute-mvp', source: 'ADMIN', supersedesVersion: 'mvp-v1' };

function draft(overrides: Partial<SafetyRuleDraftDefinition> = {}): SafetyRuleDraftDefinition {
  return {
    confidencePolicyVersion: SAFETY_CONFIDENCE_VERSION,
    description: MVP_SCORING_SAFETY_RULE_SET.description,
    displayName: MVP_SCORING_SAFETY_RULE_SET.displayName,
    effectiveFrom: '2030-01-01T00:00:00.000Z',
    effectiveUntil: null,
    policyConfig: {
      ...SAFETY_SCORE_CONFIG,
      minimumConfidence: SAFETY_STATUS_POLICY.minimumConfidence,
      minimumScore: SAFETY_STATUS_POLICY.minimumScore,
    },
    rules: MVP_SCORING_SAFETY_RULE_SET.rules,
    schemaVersion: MVP_SCORING_SAFETY_RULE_SET.schemaVersion,
    scoreFormulaVersion: SAFETY_SCORE_FORMULA_VERSION,
    statusPolicyVersion: SAFETY_STATUS_POLICY_VERSION,
    version: 'mvp-v3',
    ...overrides,
  };
}

describe('SafetyRuleDraftValidator', () => {
  it('normalizes a publishable draft and produces a deterministic canonical hash', () => {
    const first = validator.validate(draft(), context);
    const second = validator.validate(draft({ description: ` ${draft().description} ` }), context);

    expect(first).toMatchObject({ publishable: true, valid: true });
    expect(first.errors).toEqual([]);
    expect(first.canonicalHash).toHaveLength(64);
    expect(second.canonicalHash).toBe(first.canonicalHash);
  });

  it('rejects duplicate codes, negative penalties, invalid windows and blocker precedence changes', () => {
    const [hardRule] = MVP_SAFETY_RULE_SET.rules;
    const penaltyRule = MVP_SCORING_SAFETY_RULE_SET.rules.find(
      (rule) => rule.type === 'SCORE_PENALTY',
    );
    if (hardRule === undefined || penaltyRule === undefined) throw new Error('Missing fixtures');
    const penaltyCondition = penaltyRule.condition as SafetyPenaltyCondition;
    const result = validator.validate(
      draft({
        effectiveUntil: '2029-01-01T00:00:00.000Z',
        rules: [
          { ...hardRule, isBlocker: false },
          { ...hardRule },
          {
            ...penaltyRule,
            condition: { ...penaltyCondition, basePenalty: -1 },
          },
        ],
      }),
      context,
    );

    expect(result.valid).toBe(false);
    expect(result.errors.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'BLOCKER_PRECEDENCE_INVALID',
        'DUPLICATE_RULE_CODE',
        'INVALID_EFFECTIVE_WINDOW',
        'NEGATIVE_PENALTY',
      ]),
    );
  });

  it('allows an empty structural draft but prevents publishing it', () => {
    const result = validator.validate(draft({ rules: [] }), context);
    expect(result.valid).toBe(true);
    expect(result.publishable).toBe(false);
    expect(result.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(['NO_ENABLED_BLOCKERS', 'NO_SCORING_RULES']),
    );
  });

  it('warns about unknown legacy finding codes without making the draft unreadable', () => {
    const penaltyRule = MVP_SCORING_SAFETY_RULE_SET.rules.find(
      (rule) => rule.type === 'SCORE_PENALTY' && rule.condition.evaluator === 'FINDING_CODE',
    );
    if (penaltyRule === undefined || penaltyRule.condition.evaluator !== 'FINDING_CODE')
      throw new Error('Missing finding-code fixture');

    const result = validator.validate(
      draft({
        rules: [
          {
            ...penaltyRule,
            condition: {
              ...penaltyRule.condition,
              findingCodes: ['LEGACY_PROVIDER_FINDING'],
            },
          },
        ],
      }),
      context,
    );

    expect(result.valid).toBe(true);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({
        code: 'UNKNOWN_FINDING_CODE',
        path: 'rules.0.condition.findingCodes.0',
      }),
    );
  });

  it('returns editable nested field paths in the submitted rule order', () => {
    const penaltyRule = MVP_SCORING_SAFETY_RULE_SET.rules.find(
      (rule) => rule.type === 'SCORE_PENALTY',
    );
    const hardRule = MVP_SAFETY_RULE_SET.rules[0];
    if (penaltyRule === undefined || hardRule === undefined) throw new Error('Missing fixtures');
    const penaltyCondition = penaltyRule.condition as SafetyPenaltyCondition;
    const result = validator.validate(
      draft({
        rules: [
          { ...hardRule, code: 'RULE_Z', evaluationOrder: 2 },
          {
            ...penaltyRule,
            code: 'RULE_A',
            condition: {
              ...penaltyCondition,
              basePenalty: 15,
              evaluator: 'FINDING_CODE',
              findingCodes: [],
              maximumPenalty: 5,
            },
            evaluationOrder: 1,
          },
        ],
      }),
      context,
    );

    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'MISSING_FINDING_CODE',
          path: 'rules.1.condition.findingCodes',
        }),
        expect.objectContaining({
          code: 'INVALID_PENALTY_CAP',
          path: 'rules.1.condition.maximumPenalty',
        }),
      ]),
    );
  });

  it('uses DTO field paths for policy errors and marks every duplicated order', () => {
    const [firstRule, secondRule] = MVP_SCORING_SAFETY_RULE_SET.rules;
    if (firstRule === undefined || secondRule === undefined) throw new Error('Missing fixtures');
    const result = validator.validate(
      draft({
        policyConfig: {
          ...draft().policyConfig,
          baseScore: 101,
          minimumConfidence: -1,
        },
        rules: [
          { ...firstRule, code: 'FIRST_RULE', evaluationOrder: 1 },
          { ...secondRule, code: 'SECOND_RULE', evaluationOrder: 1 },
        ],
      }),
      context,
    );

    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'INVALID_BASE_SCORE', path: 'policyConfig.baseScore' }),
        expect.objectContaining({
          code: 'INVALID_STATUS_THRESHOLD',
          path: 'policyConfig.minimumConfidence',
        }),
        expect.objectContaining({ code: 'INVALID_RULE_ORDER', path: 'rules.0.evaluationOrder' }),
        expect.objectContaining({ code: 'INVALID_RULE_ORDER', path: 'rules.1.evaluationOrder' }),
      ]),
    );
  });

  it('returns a typed diff for rule additions, removals and policy changes', () => {
    const before = validator.validate(draft({ rules: MVP_SAFETY_RULE_SET.rules }), context);
    const after = validator.validate(
      draft({ policyConfig: { ...draft().policyConfig, minimumScore: 85 } }),
      context,
    );
    if (before.normalized === null || after.normalized === null) throw new Error('Invalid fixture');

    const diff = validator.diff(before.normalized, after.normalized);
    expect(diff.addedRules.length).toBeGreaterThan(0);
    expect(diff.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ changeType: 'CHANGED', impact: 'HIGH', path: 'policyConfig' }),
      ]),
    );
  });
});
