import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';

import type { SafetyRulePolicyConfig } from './safety-rule.types';

export const SAFETY_SCORE_FORMULA_VERSION = 'safety-score-mvp-v1';
export const SAFETY_SCORE_CONFIG_VERSION = 'safety-score-config-mvp-v1';
export const SAFETY_CONFIDENCE_VERSION = 'safety-confidence-mvp-v1';
export const SAFETY_STATUS_POLICY_VERSION = 'safety-status-policy-mvp-v1';

export const SAFETY_SCORE_CONFIG = {
  baseScore: 100,
  categoryCaps: {
    BATTERY: 15,
    DATA_QUALITY: 15,
    RESTRICTED_ZONE: 35,
    SYSTEM: 15,
    TERRAIN: 30,
    WEATHER: 35,
  },
} as const;

export const SAFETY_SCORE_CONFIG_HASH = sha256CanonicalJson({
  version: SAFETY_SCORE_CONFIG_VERSION,
  ...SAFETY_SCORE_CONFIG,
});

export const SAFETY_STATUS_POLICY = {
  minimumConfidence: 80,
  minimumScore: 80,
} as const;

export type SafetyConfidenceLevel = 'HIGH' | 'LOW' | 'MEDIUM' | 'UNAVAILABLE';
export type SafetyStatus = 'BLOCKED' | 'READY_CANDIDATE' | 'WARNING';
export type SafetyPenaltyCategory = keyof typeof SAFETY_SCORE_CONFIG.categoryCaps;

export type ScoringPenalty = Readonly<{
  category: SafetyPenaltyCategory;
  evaluationOrder: number;
  penaltyKey: string;
  points: number;
  ruleCode: string;
}>;

export type ScoreSummary = Readonly<{
  baseScore: number;
  cappedCategories: readonly string[];
  categoryTotals: Readonly<Record<SafetyPenaltyCategory, number>>;
  finalScore: number;
  formulaVersion: string;
  penaltyCount: number;
  totalPenalty: number;
}>;

export function calculateSafetyScore(
  penalties: readonly ScoringPenalty[],
  policy: SafetyRulePolicyConfig = {
    ...SAFETY_SCORE_CONFIG,
    ...SAFETY_STATUS_POLICY,
  },
  formulaVersion = SAFETY_SCORE_FORMULA_VERSION,
): ScoreSummary {
  const categoryTotals: Record<SafetyPenaltyCategory, number> = {
    BATTERY: 0,
    DATA_QUALITY: 0,
    RESTRICTED_ZONE: 0,
    SYSTEM: 0,
    TERRAIN: 0,
    WEATHER: 0,
  };
  for (const penalty of penalties) categoryTotals[penalty.category] += penalty.points;
  const cappedCategories: string[] = [];
  for (const category of Object.keys(categoryTotals) as SafetyPenaltyCategory[]) {
    const cap = policy.categoryCaps[category];
    if (categoryTotals[category] > cap) {
      categoryTotals[category] = cap;
      cappedCategories.push(category);
    }
  }
  const totalPenalty = Object.values(categoryTotals).reduce((total, value) => total + value, 0);
  return {
    baseScore: policy.baseScore,
    cappedCategories,
    categoryTotals,
    finalScore: Math.max(0, Math.min(100, policy.baseScore - totalPenalty)),
    formulaVersion,
    penaltyCount: penalties.length,
    totalPenalty,
  };
}

export type ConfidenceInput = Readonly<{
  batteryConfidence: number | null;
  hasCompleteRuleEvidence: boolean;
  providerStates: readonly Readonly<{
    confidence: number | null;
    current: boolean;
    present: boolean;
    provider: string;
    qualityWarning: boolean;
  }>[];
  unresolvedCount: number;
}>;

export type ConfidenceSummary = Readonly<{
  components: Readonly<Record<string, number | null>>;
  level: SafetyConfidenceLevel;
  reasons: readonly string[];
  score: number | null;
}>;

export function calculateSafetyConfidence(input: ConfidenceInput): ConfidenceSummary {
  if (!input.hasCompleteRuleEvidence) {
    return {
      components: { rules: 0 },
      level: 'UNAVAILABLE',
      reasons: ['SAFETY_RULE_RESULT_UNRESOLVED'],
      score: null,
    };
  }
  let score = 100;
  const reasons: string[] = ['SAFETY_RULE_SET_VERIFIED', 'SAFETY_EVIDENCE_COMPLETE'];
  const components: Record<string, number | null> = { rules: 100 };
  for (const provider of input.providerStates.toSorted((left, right) =>
    left.provider.localeCompare(right.provider),
  )) {
    const key = provider.provider.toLowerCase();
    if (!provider.present) {
      score -= 30;
      components[key] = null;
      reasons.push(`${provider.provider}_PROVIDER_MISSING`);
      continue;
    }
    components[key] = provider.confidence;
    if (!provider.current) {
      score -= 15;
      reasons.push(`${provider.provider}_DATA_STALE`);
    }
    if (provider.qualityWarning) {
      score -= 12;
      reasons.push(`${provider.provider}_DATA_PARTIAL`);
    }
    if (provider.confidence !== null && provider.confidence < 80) {
      score -= Math.ceil((80 - provider.confidence) / 4);
      reasons.push(`${provider.provider}_CONFIDENCE_REDUCED`);
    }
  }
  components.battery = input.batteryConfidence;
  if (input.batteryConfidence === null) {
    score -= 20;
    reasons.push('BATTERY_CONFIDENCE_UNAVAILABLE');
  } else if (input.batteryConfidence < 80) {
    score -= Math.ceil((80 - input.batteryConfidence) / 3);
    reasons.push('BATTERY_CONFIDENCE_REDUCED');
  }
  if (input.unresolvedCount > 0) {
    score -= 25;
    reasons.push('SAFETY_RULE_RESULT_UNRESOLVED');
  }
  score = Math.max(0, Math.min(100, score));
  return {
    components,
    level: score >= 80 ? 'HIGH' : score >= 55 ? 'MEDIUM' : 'LOW',
    reasons: [...new Set(reasons)].toSorted(),
    score,
  };
}

export type SafetyStatusInput = Readonly<{
  confidence: ConfidenceSummary;
  hasBlockers: boolean;
  penalties: readonly ScoringPenalty[];
  requiredProvidersPresent: boolean;
  score: ScoreSummary;
  unresolvedCount: number;
}>;

export type SafetyStatusSummary = Readonly<{ reasons: readonly string[]; status: SafetyStatus }>;

export function resolveSafetyStatus(
  input: SafetyStatusInput,
  policy: Pick<SafetyRulePolicyConfig, 'minimumConfidence' | 'minimumScore'> = SAFETY_STATUS_POLICY,
): SafetyStatusSummary {
  if (input.hasBlockers) return { reasons: ['HARD_RULE_BLOCKER_PRESENT'], status: 'BLOCKED' };
  const reasons: string[] = [];
  if (input.score.finalScore < policy.minimumScore) reasons.push('SCORE_BELOW_READY_THRESHOLD');
  if (input.confidence.score === null || input.confidence.score < policy.minimumConfidence) {
    reasons.push('CONFIDENCE_BELOW_READY_THRESHOLD');
  }
  if (input.penalties.length > 0) reasons.push('NON_BLOCKING_PENALTIES_PRESENT');
  if (!input.requiredProvidersPresent) reasons.push('REQUIRED_PROVIDER_OUTPUT_MISSING');
  if (input.unresolvedCount > 0) reasons.push('SAFETY_EVIDENCE_UNRESOLVED');
  return reasons.length === 0
    ? {
        reasons: ['NO_HARD_RULE_BLOCKERS', 'READY_THRESHOLDS_MET', 'REQUIRED_DATA_COMPLETE'],
        status: 'READY_CANDIDATE',
      }
    : { reasons: reasons.toSorted(), status: 'WARNING' };
}
