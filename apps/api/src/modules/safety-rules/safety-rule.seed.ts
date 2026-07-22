import type { DataSource, EntityManager } from 'typeorm';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';

import { SafetyRule } from './entities/safety-rule.entity';
import { SafetyRuleSet } from './entities/safety-rule-set.entity';
import {
  SAFETY_RULE_SCHEMA_VERSION,
  SAFETY_RULE_SET_KEY_MVP,
  SAFETY_RULE_SET_VERSION_MVP,
  SAFETY_RULE_SET_VERSION_MVP_SCORING,
  type SafetyRuleSetDefinition,
} from './safety-rule.types';
import {
  SAFETY_CONFIDENCE_VERSION,
  SAFETY_SCORE_CONFIG,
  SAFETY_SCORE_FORMULA_VERSION,
  SAFETY_STATUS_POLICY,
  SAFETY_STATUS_POLICY_VERSION,
} from './safety-scoring.policy';

export const MVP_SAFETY_RULE_SET: SafetyRuleSetDefinition = {
  description: 'Versioned MVP hard rules evaluated from immutable provider outputs.',
  displayName: 'SkyRoute MVP safety rules',
  effectiveFrom: '2020-01-01T00:00:00.000Z',
  effectiveUntil: null,
  key: SAFETY_RULE_SET_KEY_MVP,
  rules: [
    {
      category: 'RESTRICTED_ZONE',
      code: 'SAFETY_RESTRICTED_ZONE_PROHIBITED_INTERSECTION',
      condition: {
        evaluator: 'RESTRICTED_ZONE_PROHIBITED_INTERSECTION',
        schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
      },
      enabled: true,
      evaluationOrder: 10,
      evidenceRequired: ['location', 'sourceVersion'],
      isBlocker: true,
      message: 'The route intersects a prohibited restricted zone.',
      reasonCode: 'ROUTE_INTERSECTS_PROHIBITED_ZONE',
      recommendation: 'Adjust the route or waypoints so the route avoids the prohibited zone.',
      severity: 'CRITICAL',
      type: 'HARD_BLOCKER',
    },
    {
      category: 'WEATHER',
      code: 'SAFETY_WEATHER_WIND_LIMIT_EXCEEDED',
      condition: {
        evaluator: 'WEATHER_SUSTAINED_WIND_LIMIT',
        schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
      },
      enabled: true,
      evaluationOrder: 20,
      evidenceRequired: ['location', 'measuredValue', 'sourceVersion', 'thresholdValue'],
      isBlocker: true,
      message: 'Forecast sustained wind exceeds the drone wind limit.',
      reasonCode: 'WIND_EXCEEDS_DRONE_LIMIT',
      recommendation: 'Change the scheduled time or route, then run a new analysis.',
      severity: 'CRITICAL',
      type: 'HARD_BLOCKER',
    },
    {
      category: 'WEATHER',
      code: 'SAFETY_WEATHER_GUST_LIMIT_EXCEEDED',
      condition: { evaluator: 'WEATHER_GUST_LIMIT', schemaVersion: SAFETY_RULE_SCHEMA_VERSION },
      enabled: true,
      evaluationOrder: 30,
      evidenceRequired: ['location', 'measuredValue', 'sourceVersion', 'thresholdValue'],
      isBlocker: true,
      message: 'Forecast wind gusts exceed the drone wind limit.',
      reasonCode: 'GUST_EXCEEDS_DRONE_LIMIT',
      recommendation: 'Change the scheduled time or route, then run a new analysis.',
      severity: 'CRITICAL',
      type: 'HARD_BLOCKER',
    },
    {
      category: 'BATTERY',
      code: 'SAFETY_BATTERY_CAPACITY_INSUFFICIENT',
      condition: { evaluator: 'BATTERY_CAPACITY', schemaVersion: SAFETY_RULE_SCHEMA_VERSION },
      enabled: true,
      evaluationOrder: 40,
      evidenceRequired: ['measuredValue', 'sourceVersion', 'thresholdValue', 'timeline'],
      isBlocker: true,
      message: 'The upper battery estimate exceeds usable battery capacity.',
      reasonCode: 'BATTERY_UPPER_ESTIMATE_EXCEEDS_CAPACITY',
      recommendation: 'Reduce mission demand or use a suitable battery, then run a new analysis.',
      severity: 'CRITICAL',
      type: 'HARD_BLOCKER',
    },
    {
      category: 'BATTERY',
      code: 'SAFETY_BATTERY_RETURN_RESERVE_NOT_MET',
      condition: { evaluator: 'BATTERY_RETURN_RESERVE', schemaVersion: SAFETY_RULE_SCHEMA_VERSION },
      enabled: true,
      evaluationOrder: 50,
      evidenceRequired: ['measuredValue', 'sourceVersion', 'thresholdValue', 'timeline'],
      isBlocker: true,
      message: 'The upper battery estimate does not retain the configured return reserve.',
      reasonCode: 'BATTERY_RETURN_RESERVE_BELOW_POLICY',
      recommendation:
        'Reduce mission demand or increase the available reserve before a new analysis.',
      severity: 'CRITICAL',
      type: 'HARD_BLOCKER',
    },
  ],
  schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
  source: 'MVP_SEED',
  supersedesVersion: null,
  version: SAFETY_RULE_SET_VERSION_MVP,
};

const scoringRules: SafetyRuleSetDefinition['rules'] = [
  {
    category: 'RESTRICTED_ZONE',
    code: 'SAFETY_RESTRICTED_ZONE_WARNING_INTERSECTION',
    condition: {
      aggregation: 'SUM_CAPPED',
      basePenalty: 16,
      evaluator: 'FINDING_CODE',
      findingCodes: ['RESTRICTED_ZONE_INTERSECTION_WARNING'],
      maximumPenalty: 30,
      scaling: { mode: 'COUNT_CAPPED', maximumOccurrences: 2 },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 110,
    evidenceRequired: ['location', 'sourceVersion'],
    isBlocker: false,
    message: 'The route intersects an advisory restricted zone.',
    reasonCode: 'ROUTE_INTERSECTS_ADVISORY_ZONE',
    recommendation: 'Review the zone conditions or reroute this segment.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'RESTRICTED_ZONE',
    code: 'SAFETY_RESTRICTED_ZONE_PROXIMITY',
    condition: {
      aggregation: 'SUM_CAPPED',
      basePenalty: 10,
      evaluator: 'FINDING_CODE',
      findingCodes: ['RESTRICTED_ZONE_PROXIMITY_WARNING'],
      maximumPenalty: 20,
      scaling: { mode: 'COUNT_CAPPED', maximumOccurrences: 2 },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 120,
    evidenceRequired: ['location', 'sourceVersion'],
    isBlocker: false,
    message: 'The route is close to a prohibited restricted zone.',
    reasonCode: 'ROUTE_NEAR_PROHIBITED_ZONE',
    recommendation: 'Increase the route clearance from the restricted-zone boundary.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'WEATHER',
    code: 'SAFETY_WEATHER_WIND_APPROACHING_LIMIT',
    condition: {
      aggregation: 'MAXIMUM',
      basePenalty: 8,
      evaluator: 'FINDING_CODE',
      findingCodes: ['WEATHER_WIND_LIMIT_APPROACHING', 'WEATHER_GUST_LIMIT_APPROACHING'],
      maximumPenalty: 16,
      scaling: { lowerBound: 1, mode: 'LINEAR_RATIO', upperBound: 1.25 },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 210,
    evidenceRequired: ['location', 'measuredValue', 'sourceVersion', 'thresholdValue'],
    isBlocker: false,
    message: 'Forecast wind is approaching the drone operating limit.',
    reasonCode: 'WIND_APPROACHES_DRONE_LIMIT',
    recommendation: 'Review conditions near departure and consider another flight time.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'WEATHER',
    code: 'SAFETY_WEATHER_PRECIPITATION',
    condition: {
      aggregation: 'MAXIMUM',
      basePenalty: 10,
      evaluator: 'FINDING_CODE',
      findingCodes: ['WEATHER_PRECIPITATION_ADVISORY'],
      maximumPenalty: 10,
      scaling: { mode: 'FIXED' },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 220,
    evidenceRequired: ['sourceVersion'],
    isBlocker: false,
    message: 'Precipitation is forecast near the route.',
    reasonCode: 'PRECIPITATION_ADVISORY',
    recommendation: 'Review current weather and aircraft operating guidance before flight.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'WEATHER',
    code: 'SAFETY_WEATHER_LOW_VISIBILITY',
    condition: {
      aggregation: 'MAXIMUM',
      basePenalty: 12,
      evaluator: 'FINDING_CODE',
      findingCodes: ['WEATHER_LOW_VISIBILITY_ADVISORY'],
      maximumPenalty: 12,
      scaling: { mode: 'FIXED' },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 230,
    evidenceRequired: ['sourceVersion'],
    isBlocker: false,
    message: 'Low visibility is forecast near the route.',
    reasonCode: 'LOW_VISIBILITY_ADVISORY',
    recommendation: 'Confirm visual conditions before flight.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'WEATHER',
    code: 'SAFETY_WEATHER_DATA_QUALITY',
    condition: {
      aggregation: 'MAXIMUM',
      basePenalty: 10,
      evaluator: 'FINDING_CODE',
      findingCodes: ['WEATHER_DATA_QUALITY_REDUCED', 'WEATHER_CONFIDENCE_LOW'],
      maximumPenalty: 10,
      scaling: { mode: 'DATA_QUALITY' },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 240,
    evidenceRequired: ['sourceVersion'],
    isBlocker: false,
    message: 'Weather data quality is reduced.',
    reasonCode: 'WEATHER_DATA_QUALITY_REDUCED',
    recommendation: 'Refresh this analysis closer to departure and verify local conditions.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'TERRAIN',
    code: 'SAFETY_TERRAIN_CLEARANCE',
    condition: {
      aggregation: 'SUM_CAPPED',
      basePenalty: 10,
      evaluator: 'FINDING_CODE',
      findingCodes: ['TERRAIN_CLEARANCE_LOW', 'TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE'],
      maximumPenalty: 25,
      scaling: { mode: 'COUNT_CAPPED', maximumOccurrences: 2 },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 310,
    evidenceRequired: ['sourceVersion'],
    isBlocker: false,
    message: 'Terrain clearance warnings were found on the route.',
    reasonCode: 'TERRAIN_CLEARANCE_ADVISORY',
    recommendation: 'Review route altitude and terrain data before flight.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'TERRAIN',
    code: 'SAFETY_TERRAIN_DATA_QUALITY',
    condition: {
      aggregation: 'MAXIMUM',
      basePenalty: 12,
      evaluator: 'FINDING_CODE',
      findingCodes: [
        'TERRAIN_ELEVATION_CHANGE_LARGE',
        'TERRAIN_COVERAGE_LOW',
        'TERRAIN_DATA_LOW_RESOLUTION',
        'TERRAIN_DATA_UNAVAILABLE',
      ],
      maximumPenalty: 15,
      scaling: { mode: 'DATA_QUALITY' },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 320,
    evidenceRequired: ['sourceVersion'],
    isBlocker: false,
    message: 'Terrain coverage or resolution is reduced.',
    reasonCode: 'TERRAIN_DATA_QUALITY_REDUCED',
    recommendation: 'Review terrain coverage and rerun the analysis when better data is available.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
  {
    category: 'BATTERY',
    code: 'SAFETY_BATTERY_CONFIDENCE',
    condition: {
      aggregation: 'MAXIMUM',
      basePenalty: 8,
      evaluator: 'BATTERY_CONFIDENCE',
      maximumPenalty: 15,
      scaling: { lowerBound: 0, mode: 'LINEAR_RATIO', upperBound: 80 },
      schemaVersion: SAFETY_RULE_SCHEMA_VERSION,
    },
    enabled: true,
    evaluationOrder: 410,
    evidenceRequired: ['sourceVersion'],
    isBlocker: false,
    message: 'Battery estimate confidence is reduced.',
    reasonCode: 'BATTERY_CONFIDENCE_REDUCED',
    recommendation: 'Verify payload, battery condition, and weather inputs before flight.',
    severity: 'WARNING',
    type: 'SCORE_PENALTY',
  },
];

export const MVP_SCORING_SAFETY_RULE_SET: SafetyRuleSetDefinition = {
  ...MVP_SAFETY_RULE_SET,
  description: 'Versioned MVP hard rules and non-blocking scoring policy.',
  displayName: 'SkyRoute MVP safety rules and scoring',
  effectiveFrom: '2020-01-01T00:00:00.001Z',
  rules: [...MVP_SAFETY_RULE_SET.rules, ...scoringRules],
  supersedesVersion: SAFETY_RULE_SET_VERSION_MVP,
  version: SAFETY_RULE_SET_VERSION_MVP_SCORING,
};

export function safetyRuleSetHash(definition: SafetyRuleSetDefinition): string {
  const { supersedesVersion, ...legacyCompatible } = definition;
  return sha256CanonicalJson(
    supersedesVersion === null ? legacyCompatible : { ...legacyCompatible, supersedesVersion },
  );
}

export class SafetyRuleSeedConflictError extends Error {
  public constructor() {
    super('SAFETY_RULE_SEED_CONFLICT');
    this.name = 'SafetyRuleSeedConflictError';
  }
}

export async function seedSafetyRules(
  dataSource: DataSource,
  definition?: SafetyRuleSetDefinition,
): Promise<Readonly<{ inserted: number; skipped: number }>> {
  const definitions =
    definition === undefined ? [MVP_SAFETY_RULE_SET, MVP_SCORING_SAFETY_RULE_SET] : [definition];
  return dataSource.transaction(async (manager) => {
    let inserted = 0;
    let skipped = 0;
    for (const item of definitions) {
      const result = await seedSafetyRulesWithManager(manager, item);
      inserted += result.inserted;
      skipped += result.skipped;
    }
    return { inserted, skipped };
  });
}

async function seedSafetyRulesWithManager(
  manager: EntityManager,
  definition: SafetyRuleSetDefinition,
): Promise<Readonly<{ inserted: number; skipped: number }>> {
  const hash = safetyRuleSetHash(definition);
  const sets = manager.getRepository(SafetyRuleSet);
  const existing = await sets.findOne({
    where: { key: definition.key, version: definition.version },
  });
  if (existing !== null) {
    if (existing.configHash !== hash) throw new SafetyRuleSeedConflictError();
    return { inserted: 0, skipped: definition.rules.length + 1 };
  }

  const supersedes =
    definition.supersedesVersion === null
      ? null
      : await sets.findOne({
          where: { key: definition.key, version: definition.supersedesVersion },
        });
  if (definition.supersedesVersion !== null && supersedes === null) {
    throw new SafetyRuleSeedConflictError();
  }
  const ruleSet = await sets.save(
    sets.create({
      archivedAt: null,
      canonicalConfig: definition,
      confidencePolicyVersion: SAFETY_CONFIDENCE_VERSION,
      configHash: hash,
      description: definition.description,
      displayName: definition.displayName,
      effectiveFrom: new Date(definition.effectiveFrom),
      effectiveUntil:
        definition.effectiveUntil === null ? null : new Date(definition.effectiveUntil),
      key: definition.key,
      publishedAt: new Date(),
      policyConfig: definition.policyConfig ?? {
        ...SAFETY_SCORE_CONFIG,
        minimumConfidence: SAFETY_STATUS_POLICY.minimumConfidence,
        minimumScore: SAFETY_STATUS_POLICY.minimumScore,
      },
      revision: 1,
      schemaVersion: definition.schemaVersion,
      scoreFormulaVersion: SAFETY_SCORE_FORMULA_VERSION,
      source: definition.source,
      status: 'PUBLISHED',
      statusPolicyVersion: SAFETY_STATUS_POLICY_VERSION,
      supersedesSafetyRuleSetId: supersedes?.id ?? null,
      version: definition.version,
    }),
  );
  const rules = definition.rules
    .toSorted((left, right) => left.evaluationOrder - right.evaluationOrder)
    .map((rule) =>
      manager.getRepository(SafetyRule).create({
        category: rule.category,
        code: rule.code,
        conditionConfig: rule.condition,
        enabled: rule.enabled,
        evaluationOrder: rule.evaluationOrder,
        evidenceRequired: rule.evidenceRequired,
        isBlocker: rule.isBlocker,
        message: rule.message,
        reasonCode: rule.reasonCode,
        recommendation: rule.recommendation,
        safetyRuleSetId: ruleSet.id,
        severity: rule.severity,
        type: rule.type,
      }),
    );
  await manager.getRepository(SafetyRule).save(rules);
  return { inserted: rules.length + 1, skipped: 0 };
}
