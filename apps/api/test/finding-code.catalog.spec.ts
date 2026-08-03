import { describe, expect, it } from 'vitest';

import {
  getSafetyFindingCatalogItem,
  SAFETY_FINDING_CATALOG,
} from '@api/modules/analyses/finding-code.catalog';
import { MVP_SCORING_SAFETY_RULE_SET } from '@api/modules/safety-rules/safety-rule.seed';
import type { SafetyPenaltyCondition } from '@api/modules/safety-rules/safety-rule.types';

describe('safety finding catalog', () => {
  it('keeps every runtime finding code unique with stable metadata', () => {
    expect(SAFETY_FINDING_CATALOG).toHaveLength(19);
    expect(new Set(SAFETY_FINDING_CATALOG.map((item) => item.code))).toHaveProperty('size', 19);
    for (const item of SAFETY_FINDING_CATALOG) {
      expect(item.status).toBe('ACTIVE');
      expect(item.defaultReasonCode).toMatch(/^[A-Z][A-Z0-9_]+$/);
      expect(item.scoringEligible).toBe(!item.blocksReady);
      expect(getSafetyFindingCatalogItem(item.code)).toBe(item);
    }
    expect(getSafetyFindingCatalogItem('LEGACY_UNKNOWN_FINDING')).toBeNull();
  });

  it('contains every finding code used by the immutable MVP scoring seed', () => {
    const configuredCodes = MVP_SCORING_SAFETY_RULE_SET.rules.flatMap((rule) => {
      const condition = rule.condition as Partial<SafetyPenaltyCondition>;
      return condition.evaluator === 'FINDING_CODE' ? (condition.findingCodes ?? []) : [];
    });

    for (const code of configuredCodes) {
      expect(getSafetyFindingCatalogItem(code)).toMatchObject({
        code,
        scoringEligible: true,
        status: 'ACTIVE',
      });
    }
  });
});
