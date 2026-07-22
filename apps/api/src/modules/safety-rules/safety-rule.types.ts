export const SAFETY_RULE_SCHEMA_VERSION = 'safety-rule-schema-v1';
export const SAFETY_RULE_ENGINE_VERSION = 'safety-hard-rule-engine-v1';
export const SAFETY_RULE_SET_KEY_MVP = 'skyroute-mvp';
export const SAFETY_RULE_SET_VERSION_MVP = 'mvp-v1';
export const SAFETY_RULE_SET_VERSION_MVP_SCORING = 'mvp-v2';

export type SafetyRuleCategory =
  'RESTRICTED_ZONE' | 'WEATHER' | 'TERRAIN' | 'BATTERY' | 'DATA_QUALITY' | 'SYSTEM';
export type SafetyRuleType = 'HARD_BLOCKER' | 'NON_BLOCKING' | 'DATA_QUALITY' | 'SCORE_PENALTY';
export type SafetyRuleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type SafetyRulePolicyConfig = Readonly<{
  baseScore: number;
  categoryCaps: Readonly<Record<SafetyRuleCategory, number>>;
  minimumConfidence: number;
  minimumScore: number;
}>;

export type SafetyRuleEvidenceField =
  'location' | 'measuredValue' | 'sourceVersion' | 'thresholdValue' | 'timeline';

export type SafetyHardRuleCondition = Readonly<{
  evaluator: SafetyRuleEvaluatorKey;
  schemaVersion: typeof SAFETY_RULE_SCHEMA_VERSION;
}>;

export type SafetyPenaltyScaling =
  | Readonly<{ mode: 'FIXED' }>
  | Readonly<{ lowerBound: number; mode: 'LINEAR_RATIO'; upperBound: number }>
  | Readonly<{
      mode: 'TIERED';
      tiers: readonly Readonly<{ minimum: number; points: number }>[];
    }>
  | Readonly<{ maximumOccurrences: number; mode: 'COUNT_CAPPED' }>
  | Readonly<{ mode: 'DATA_QUALITY' }>;

export type SafetyPenaltyCondition = Readonly<{
  aggregation: 'MAXIMUM' | 'SUM_CAPPED' | 'COUNT_CAPPED';
  evaluator: 'BATTERY_CONFIDENCE' | 'FINDING_CODE';
  findingCodes?: readonly string[];
  maximumPenalty: number;
  basePenalty: number;
  scaling: SafetyPenaltyScaling;
  schemaVersion: typeof SAFETY_RULE_SCHEMA_VERSION;
}>;

export type SafetyRuleCondition = SafetyHardRuleCondition | SafetyPenaltyCondition;

export type SafetyRuleEvaluatorKey =
  | 'RESTRICTED_ZONE_PROHIBITED_INTERSECTION'
  | 'WEATHER_SUSTAINED_WIND_LIMIT'
  | 'WEATHER_GUST_LIMIT'
  | 'BATTERY_CAPACITY'
  | 'BATTERY_RETURN_RESERVE';

export type SafetyRuleDefinition = Readonly<{
  category: SafetyRuleCategory;
  code: string;
  condition: SafetyRuleCondition;
  enabled: boolean;
  evaluationOrder: number;
  evidenceRequired: readonly SafetyRuleEvidenceField[];
  isBlocker: boolean;
  message: string;
  reasonCode: string;
  recommendation: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  type: SafetyRuleType;
}>;

export type SafetyRuleSetDefinition = Readonly<{
  description: string;
  displayName: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  key: string;
  policyConfig?: SafetyRulePolicyConfig;
  rules: readonly SafetyRuleDefinition[];
  schemaVersion: typeof SAFETY_RULE_SCHEMA_VERSION;
  source: string;
  supersedesVersion: string | null;
  version: string;
}>;

export type SafetyRuleDraftDefinition = Readonly<{
  confidencePolicyVersion: string;
  description: string;
  displayName: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  policyConfig: SafetyRulePolicyConfig;
  rules: readonly SafetyRuleDefinition[];
  schemaVersion: string;
  scoreFormulaVersion: string;
  statusPolicyVersion: string;
  version: string;
}>;

export type SafetyRuleCanonicalConfig = SafetyRuleDraftDefinition &
  Readonly<{
    key: string;
    source: string;
    supersedesVersion: string | null;
  }>;
