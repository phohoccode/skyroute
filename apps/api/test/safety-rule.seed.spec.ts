import { describe, expect, it } from 'vitest';

import {
  MVP_SAFETY_RULE_SET,
  MVP_SCORING_SAFETY_RULE_SET,
  safetyRuleSetHash,
} from '@api/modules/safety-rules/safety-rule.seed';

describe('MVP safety rule seed', () => {
  it('has a deterministic hash that covers immutable rule semantics', () => {
    const reordered = {
      ...MVP_SAFETY_RULE_SET,
      rules: [...MVP_SAFETY_RULE_SET.rules].map((rule) => ({
        ...rule,
        condition: { ...rule.condition },
        evidenceRequired: [...rule.evidenceRequired],
      })),
    };
    expect(safetyRuleSetHash(reordered)).toBe(safetyRuleSetHash(MVP_SAFETY_RULE_SET));
    const [firstRule, ...otherRules] = reordered.rules;
    if (firstRule === undefined) throw new Error('Expected an MVP safety rule');
    expect(
      safetyRuleSetHash({
        ...reordered,
        rules: [{ ...firstRule, reasonCode: 'CHANGED' }, ...otherRules],
      }),
    ).not.toBe(safetyRuleSetHash(MVP_SAFETY_RULE_SET));
  });

  it('declares the five MVP hard blockers with evidence requirements', () => {
    expect(MVP_SAFETY_RULE_SET.rules).toHaveLength(5);
    for (const rule of MVP_SAFETY_RULE_SET.rules) {
      expect(rule.type).toBe('HARD_BLOCKER');
      expect(rule.isBlocker).toBe(true);
      expect(rule.reasonCode).not.toHaveLength(0);
      expect(rule.evidenceRequired).not.toHaveLength(0);
    }
  });

  it('keeps v1 immutable and declares v2 scoring rules as a successor', () => {
    expect(MVP_SAFETY_RULE_SET.supersedesVersion).toBeNull();
    expect(MVP_SCORING_SAFETY_RULE_SET.supersedesVersion).toBe(MVP_SAFETY_RULE_SET.version);
    expect(MVP_SCORING_SAFETY_RULE_SET.rules).toHaveLength(MVP_SAFETY_RULE_SET.rules.length + 9);
    expect(
      MVP_SCORING_SAFETY_RULE_SET.rules.filter((rule) => rule.type === 'SCORE_PENALTY'),
    ).toHaveLength(9);
  });
});
