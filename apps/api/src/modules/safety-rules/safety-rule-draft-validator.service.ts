import { Injectable } from '@nestjs/common';

import { sha256CanonicalJson, type CanonicalJsonValue } from '@api/modules/analyses/canonical-json';
import { getSafetyFindingCatalogItem } from '@api/modules/analyses/finding-code.catalog';

import type {
  SafetyPenaltyCondition,
  SafetyRuleCanonicalConfig,
  SafetyRuleCategory,
  SafetyRuleDefinition,
  SafetyRuleDraftDefinition,
  SafetyRuleEvidenceField,
  SafetyRuleEvaluatorKey,
  SafetyRuleType,
} from './safety-rule.types';
import { SAFETY_RULE_SCHEMA_VERSION } from './safety-rule.types';

const categories: readonly SafetyRuleCategory[] = [
  'RESTRICTED_ZONE',
  'WEATHER',
  'TERRAIN',
  'BATTERY',
  'DATA_QUALITY',
  'SYSTEM',
];
const types: readonly SafetyRuleType[] = [
  'HARD_BLOCKER',
  'NON_BLOCKING',
  'DATA_QUALITY',
  'SCORE_PENALTY',
];
const hardEvaluators: readonly SafetyRuleEvaluatorKey[] = [
  'RESTRICTED_ZONE_PROHIBITED_INTERSECTION',
  'WEATHER_SUSTAINED_WIND_LIMIT',
  'WEATHER_GUST_LIMIT',
  'BATTERY_CAPACITY',
  'BATTERY_RETURN_RESERVE',
];
const evidenceFields: readonly SafetyRuleEvidenceField[] = [
  'location',
  'measuredValue',
  'sourceVersion',
  'thresholdValue',
  'timeline',
];

export type SafetyRuleValidationIssue = Readonly<{
  code: string;
  message: string;
  path: string;
}>;

export type SafetyRuleValidationResult = Readonly<{
  canonicalHash: string | null;
  errors: readonly SafetyRuleValidationIssue[];
  normalized: SafetyRuleCanonicalConfig | null;
  publishable: boolean;
  summary: Readonly<{
    blockerCount: number;
    enabledCount: number;
    penaltyCount: number;
    ruleCount: number;
  }>;
  valid: boolean;
  warnings: readonly SafetyRuleValidationIssue[];
}>;

export type SafetyRuleDiffItem = Readonly<{
  after: unknown;
  before: unknown;
  changeType: 'ADDED' | 'CHANGED' | 'REMOVED';
  impact: 'HIGH' | 'LOW' | 'MEDIUM';
  path: string;
  warning: string | null;
}>;

export type SafetyRuleDiff = Readonly<{
  addedRules: readonly string[];
  changedRules: readonly string[];
  items: readonly SafetyRuleDiffItem[];
  removedRules: readonly string[];
}>;

function issue(code: string, message: string, path: string): SafetyRuleValidationIssue {
  return { code, message, path };
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nonEmpty(value: string): boolean {
  return value.trim().length > 0;
}

function normalizeRule(rule: SafetyRuleDefinition): SafetyRuleDefinition {
  return {
    ...rule,
    code: rule.code.trim().toUpperCase(),
    evaluationOrder: Math.trunc(rule.evaluationOrder),
    evidenceRequired: [...new Set(rule.evidenceRequired)].toSorted(),
    message: rule.message.trim(),
    reasonCode: rule.reasonCode.trim().toUpperCase(),
    recommendation: rule.recommendation.trim(),
  };
}

function validatePenalty(
  condition: SafetyPenaltyCondition,
  path: string,
  errors: SafetyRuleValidationIssue[],
  warnings: SafetyRuleValidationIssue[],
): void {
  if (!finite(condition.basePenalty) || condition.basePenalty < 0)
    errors.push(
      issue(
        'NEGATIVE_PENALTY',
        'Penalty must be a finite non-negative number.',
        `${path}.basePenalty`,
      ),
    );
  if (
    !finite(condition.maximumPenalty) ||
    condition.maximumPenalty < 0 ||
    condition.maximumPenalty < condition.basePenalty
  ) {
    errors.push(
      issue(
        'INVALID_PENALTY_CAP',
        'Maximum penalty must be at least the base penalty.',
        `${path}.maximumPenalty`,
      ),
    );
  }
  if (condition.evaluator === 'FINDING_CODE' && (condition.findingCodes?.length ?? 0) === 0)
    errors.push(
      issue(
        'MISSING_FINDING_CODE',
        'Finding-code rules require a finding code.',
        `${path}.findingCodes`,
      ),
    );
  if (condition.evaluator === 'FINDING_CODE') {
    condition.findingCodes?.forEach((code, index) => {
      if (getSafetyFindingCatalogItem(code)?.scoringEligible === true) return;
      warnings.push(
        issue(
          'UNKNOWN_FINDING_CODE',
          'Finding code is not registered as an active scoring finding.',
          `${path}.findingCodes.${index}`,
        ),
      );
    });
  }
  const scaling = condition.scaling;
  if (
    scaling.mode === 'LINEAR_RATIO' &&
    (!finite(scaling.lowerBound) ||
      !finite(scaling.upperBound) ||
      scaling.lowerBound >= scaling.upperBound)
  ) {
    errors.push(
      issue(
        'INVALID_THRESHOLD',
        'Linear thresholds must be finite and ordered.',
        `${path}.scaling`,
      ),
    );
  }
  if (
    scaling.mode === 'COUNT_CAPPED' &&
    (!Number.isInteger(scaling.maximumOccurrences) || scaling.maximumOccurrences < 1)
  ) {
    errors.push(
      issue('INVALID_THRESHOLD', 'Occurrence cap must be a positive integer.', `${path}.scaling`),
    );
  }
  if (
    scaling.mode === 'TIERED' &&
    scaling.tiers.some((tier) => !finite(tier.minimum) || !finite(tier.points) || tier.points < 0)
  ) {
    errors.push(
      issue('INVALID_THRESHOLD', 'Tier values must be finite and non-negative.', `${path}.scaling`),
    );
  }
}

function diffValue(
  items: SafetyRuleDiffItem[],
  path: string,
  before: unknown,
  after: unknown,
  impact: SafetyRuleDiffItem['impact'],
): void {
  const beforeHash =
    before === undefined ? undefined : sha256CanonicalJson(before as CanonicalJsonValue);
  const afterHash =
    after === undefined ? undefined : sha256CanonicalJson(after as CanonicalJsonValue);
  if (beforeHash === afterHash) return;
  items.push({
    after,
    before,
    changeType: before === undefined ? 'ADDED' : after === undefined ? 'REMOVED' : 'CHANGED',
    impact,
    path,
    warning: impact === 'HIGH' ? 'This change can alter new analysis outcomes.' : null,
  });
}

@Injectable()
export class SafetyRuleDraftValidator {
  public validate(
    input: SafetyRuleDraftDefinition,
    context: Readonly<{ key: string; source: string; supersedesVersion: string | null }>,
  ): SafetyRuleValidationResult {
    const errors: SafetyRuleValidationIssue[] = [];
    const warnings: SafetyRuleValidationIssue[] = [];
    const effectiveFrom = new Date(input.effectiveFrom);
    const effectiveUntil = input.effectiveUntil === null ? null : new Date(input.effectiveUntil);
    if (!Number.isFinite(effectiveFrom.getTime()))
      errors.push(
        issue('INVALID_EFFECTIVE_WINDOW', 'Effective from must be valid UTC.', 'effectiveFrom'),
      );
    if (
      effectiveUntil !== null &&
      (!Number.isFinite(effectiveUntil.getTime()) || effectiveUntil <= effectiveFrom)
    ) {
      errors.push(
        issue(
          'INVALID_EFFECTIVE_WINDOW',
          'Effective until must be later than effective from.',
          'effectiveUntil',
        ),
      );
    }
    if (!nonEmpty(input.version) || input.version.length > 80)
      errors.push(
        issue('INVALID_VERSION', 'Version is required and limited to 80 characters.', 'version'),
      );
    if (!nonEmpty(input.displayName))
      errors.push(issue('MISSING_METADATA', 'Display name is required.', 'displayName'));
    if (!nonEmpty(input.description))
      errors.push(issue('MISSING_METADATA', 'Description is required.', 'description'));
    if (input.schemaVersion !== SAFETY_RULE_SCHEMA_VERSION)
      errors.push(
        issue(
          'UNSUPPORTED_SCHEMA_VERSION',
          `Schema version must be ${SAFETY_RULE_SCHEMA_VERSION}.`,
          'schemaVersion',
        ),
      );

    const policy = input.policyConfig;
    if (!finite(policy.baseScore) || policy.baseScore < 0 || policy.baseScore > 100)
      errors.push(
        issue(
          'INVALID_BASE_SCORE',
          'Base score must be between 0 and 100.',
          'policyConfig.baseScore',
        ),
      );
    if (
      !finite(policy.minimumConfidence) ||
      policy.minimumConfidence < 0 ||
      policy.minimumConfidence > 100
    ) {
      errors.push(
        issue(
          'INVALID_STATUS_THRESHOLD',
          'Status thresholds must be between 0 and 100.',
          'policyConfig.minimumConfidence',
        ),
      );
    }
    if (!finite(policy.minimumScore) || policy.minimumScore < 0 || policy.minimumScore > 100)
      errors.push(
        issue(
          'INVALID_STATUS_THRESHOLD',
          'Status thresholds must be between 0 and 100.',
          'policyConfig.minimumScore',
        ),
      );
    for (const category of categories) {
      const cap = policy.categoryCaps[category];
      if (!finite(cap) || cap < 0 || cap > 100)
        errors.push(
          issue(
            'INVALID_CATEGORY_CAP',
            'Category caps must be between 0 and 100.',
            `policyConfig.categoryCaps.${category}`,
          ),
        );
    }

    const normalizedInputRules = input.rules.map(normalizeRule);
    const normalizedRules = [...normalizedInputRules].toSorted((left, right) => {
      const order = left.evaluationOrder - right.evaluationOrder;
      return order === 0 ? left.code.localeCompare(right.code) : order;
    });
    const codeCounts = new Map<string, number>();
    const orderCounts = new Map<number, number>();
    for (const rule of normalizedInputRules) {
      codeCounts.set(rule.code, (codeCounts.get(rule.code) ?? 0) + 1);
      orderCounts.set(rule.evaluationOrder, (orderCounts.get(rule.evaluationOrder) ?? 0) + 1);
    }
    normalizedInputRules.forEach((rule, index) => {
      const path = `rules.${index}`;
      if (!nonEmpty(rule.code) || (codeCounts.get(rule.code) ?? 0) > 1)
        errors.push(
          issue('DUPLICATE_RULE_CODE', 'Rule codes must be non-empty and unique.', `${path}.code`),
        );
      if (!types.includes(rule.type) || !categories.includes(rule.category))
        errors.push(issue('UNSUPPORTED_RULE', 'Rule type or category is unsupported.', path));
      if (
        !Number.isInteger(rule.evaluationOrder) ||
        rule.evaluationOrder < 0 ||
        (orderCounts.get(rule.evaluationOrder) ?? 0) > 1
      )
        errors.push(
          issue(
            'INVALID_RULE_ORDER',
            'Evaluation order must be unique and non-negative.',
            `${path}.evaluationOrder`,
          ),
        );
      if (!nonEmpty(rule.reasonCode))
        errors.push(
          issue('MISSING_RULE_EXPLANATION', 'Reason code is required.', `${path}.reasonCode`),
        );
      if (!nonEmpty(rule.message))
        errors.push(issue('MISSING_RULE_EXPLANATION', 'Message is required.', `${path}.message`));
      if (!nonEmpty(rule.recommendation))
        errors.push(
          issue(
            'MISSING_RULE_EXPLANATION',
            'Recommendation is required.',
            `${path}.recommendation`,
          ),
        );
      if (rule.evidenceRequired.some((value) => !evidenceFields.includes(value)))
        errors.push(
          issue(
            'INVALID_EVIDENCE',
            'Rule evidence contains an unsupported field.',
            `${path}.evidenceRequired`,
          ),
        );
      if (rule.type === 'HARD_BLOCKER') {
        if (!rule.isBlocker)
          errors.push(
            issue(
              'BLOCKER_PRECEDENCE_INVALID',
              'Hard blocker rules must remain blockers.',
              `${path}.isBlocker`,
            ),
          );
        if (!hardEvaluators.includes(rule.condition.evaluator as SafetyRuleEvaluatorKey))
          errors.push(
            issue(
              'UNSUPPORTED_OPERATOR',
              'Hard-rule evaluator is unsupported.',
              `${path}.condition`,
            ),
          );
      } else if (rule.type === 'SCORE_PENALTY') {
        if (rule.isBlocker)
          errors.push(
            issue(
              'BLOCKER_PRECEDENCE_INVALID',
              'Penalty rules cannot be blockers.',
              `${path}.isBlocker`,
            ),
          );
        if (
          rule.condition.evaluator !== 'FINDING_CODE' &&
          rule.condition.evaluator !== 'BATTERY_CONFIDENCE'
        )
          errors.push(
            issue('UNSUPPORTED_OPERATOR', 'Penalty evaluator is unsupported.', `${path}.condition`),
          );
        else validatePenalty(rule.condition, `${path}.condition`, errors, warnings);
      } else {
        warnings.push(
          issue(
            'RULE_TYPE_NOT_EVALUATED',
            'This MVP engine does not execute this rule type.',
            `${path}.type`,
          ),
        );
      }
      if (rule.condition.schemaVersion !== input.schemaVersion)
        errors.push(
          issue(
            'SCHEMA_VERSION_MISMATCH',
            'Rule schema version must match the rule set.',
            `${path}.condition.schemaVersion`,
          ),
        );
    });
    if (!normalizedRules.some((rule) => rule.enabled && rule.type === 'HARD_BLOCKER'))
      warnings.push(
        issue('NO_ENABLED_BLOCKERS', 'No enabled hard blockers are configured.', 'rules'),
      );
    const hasScoringRules = normalizedRules.some(
      (rule) => rule.enabled && rule.type === 'SCORE_PENALTY',
    );
    if (!hasScoringRules)
      warnings.push(
        issue(
          'NO_SCORING_RULES',
          'At least one enabled scoring rule is required to publish.',
          'rules',
        ),
      );

    const normalized: SafetyRuleCanonicalConfig = {
      ...input,
      description: input.description.trim(),
      displayName: input.displayName.trim(),
      effectiveFrom: effectiveFrom.toISOString(),
      effectiveUntil: effectiveUntil?.toISOString() ?? null,
      key: context.key,
      rules: normalizedRules,
      source: context.source,
      supersedesVersion: context.supersedesVersion,
      version: input.version.trim(),
    };
    const valid = errors.length === 0;
    return {
      canonicalHash: valid ? sha256CanonicalJson(normalized) : null,
      errors,
      normalized: valid ? normalized : null,
      publishable: valid && hasScoringRules,
      summary: {
        blockerCount: normalizedRules.filter((rule) => rule.enabled && rule.isBlocker).length,
        enabledCount: normalizedRules.filter((rule) => rule.enabled).length,
        penaltyCount: normalizedRules.filter(
          (rule) => rule.enabled && rule.type === 'SCORE_PENALTY',
        ).length,
        ruleCount: normalizedRules.length,
      },
      valid,
      warnings,
    };
  }

  public diff(
    before: SafetyRuleCanonicalConfig | null,
    after: SafetyRuleCanonicalConfig,
  ): SafetyRuleDiff {
    const items: SafetyRuleDiffItem[] = [];
    for (const path of [
      'version',
      'displayName',
      'description',
      'effectiveFrom',
      'effectiveUntil',
      'schemaVersion',
      'scoreFormulaVersion',
      'confidencePolicyVersion',
      'statusPolicyVersion',
      'policyConfig',
    ] as const) {
      diffValue(
        items,
        path,
        before?.[path],
        after[path],
        path === 'displayName' || path === 'description' ? 'LOW' : 'HIGH',
      );
    }
    const previousRules = new Map((before?.rules ?? []).map((rule) => [rule.code, rule]));
    const nextRules = new Map(after.rules.map((rule) => [rule.code, rule]));
    const allCodes = [...new Set([...previousRules.keys(), ...nextRules.keys()])].toSorted();
    for (const code of allCodes) {
      const previous = previousRules.get(code);
      const next = nextRules.get(code);
      if (previous === undefined || next === undefined) {
        diffValue(items, `rules.${code}`, previous, next, 'HIGH');
        continue;
      }
      for (const field of [
        'type',
        'category',
        'severity',
        'isBlocker',
        'evaluationOrder',
        'enabled',
        'reasonCode',
        'message',
        'recommendation',
        'condition',
        'evidenceRequired',
      ] as const) {
        diffValue(
          items,
          `rules.${code}.${field}`,
          previous[field],
          next[field],
          field === 'message' || field === 'recommendation' ? 'MEDIUM' : 'HIGH',
        );
      }
    }
    const changedRules = [
      ...new Set(
        items.flatMap((item) =>
          item.path.startsWith('rules.') ? [item.path.split('.')[1] ?? ''] : [],
        ),
      ),
    ]
      .filter(Boolean)
      .toSorted();
    return {
      addedRules: [...nextRules.keys()].filter((code) => !previousRules.has(code)).toSorted(),
      changedRules,
      items,
      removedRules: [...previousRules.keys()].filter((code) => !nextRules.has(code)).toSorted(),
    };
  }
}
