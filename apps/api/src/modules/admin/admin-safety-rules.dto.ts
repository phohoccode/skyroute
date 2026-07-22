import { z } from 'zod';

const categorySchema = z.enum([
  'RESTRICTED_ZONE',
  'WEATHER',
  'TERRAIN',
  'BATTERY',
  'DATA_QUALITY',
  'SYSTEM',
]);
const evidenceSchema = z.enum([
  'location',
  'measuredValue',
  'sourceVersion',
  'thresholdValue',
  'timeline',
]);
const hardConditionSchema = z
  .object({
    evaluator: z.enum([
      'RESTRICTED_ZONE_PROHIBITED_INTERSECTION',
      'WEATHER_SUSTAINED_WIND_LIMIT',
      'WEATHER_GUST_LIMIT',
      'BATTERY_CAPACITY',
      'BATTERY_RETURN_RESERVE',
    ]),
    schemaVersion: z.string().min(1).max(80),
  })
  .strict();
const scalingSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('FIXED') }).strict(),
  z
    .object({ mode: z.literal('LINEAR_RATIO'), lowerBound: z.number(), upperBound: z.number() })
    .strict(),
  z
    .object({
      mode: z.literal('TIERED'),
      tiers: z.array(z.object({ minimum: z.number(), points: z.number() }).strict()).max(20),
    })
    .strict(),
  z.object({ mode: z.literal('COUNT_CAPPED'), maximumOccurrences: z.number().int() }).strict(),
  z.object({ mode: z.literal('DATA_QUALITY') }).strict(),
]);
const penaltyConditionSchema = z
  .object({
    aggregation: z.enum(['MAXIMUM', 'SUM_CAPPED', 'COUNT_CAPPED']),
    evaluator: z.enum(['BATTERY_CONFIDENCE', 'FINDING_CODE']),
    findingCodes: z.array(z.string().min(1).max(120)).max(50).optional(),
    maximumPenalty: z.number(),
    basePenalty: z.number(),
    scaling: scalingSchema,
    schemaVersion: z.string().min(1).max(80),
  })
  .strict();
const ruleSchema = z
  .object({
    category: categorySchema,
    code: z.string().min(1).max(120),
    condition: z.union([hardConditionSchema, penaltyConditionSchema]),
    enabled: z.boolean(),
    evaluationOrder: z.number().int(),
    evidenceRequired: z.array(evidenceSchema).max(10),
    isBlocker: z.boolean(),
    message: z.string().min(1).max(300),
    reasonCode: z.string().min(1).max(120),
    recommendation: z.string().min(1).max(400),
    severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
    type: z.enum(['HARD_BLOCKER', 'NON_BLOCKING', 'DATA_QUALITY', 'SCORE_PENALTY']),
  })
  .strict();
const policyConfigSchema = z
  .object({
    baseScore: z.number(),
    categoryCaps: z
      .object({
        BATTERY: z.number(),
        DATA_QUALITY: z.number(),
        RESTRICTED_ZONE: z.number(),
        SYSTEM: z.number(),
        TERRAIN: z.number(),
        WEATHER: z.number(),
      })
      .strict(),
    minimumConfidence: z.number(),
    minimumScore: z.number(),
  })
  .strict();

export const safetyRuleDraftSchema = z
  .object({
    confidencePolicyVersion: z.string().min(1).max(80),
    description: z.string().min(1).max(5000),
    displayName: z.string().min(1).max(160),
    effectiveFrom: z.iso.datetime(),
    effectiveUntil: z.iso.datetime().nullable(),
    policyConfig: policyConfigSchema,
    rules: z.array(ruleSchema).max(200),
    schemaVersion: z.string().min(1).max(80),
    scoreFormulaVersion: z.string().min(1).max(80),
    statusPolicyVersion: z.string().min(1).max(80),
    version: z.string().min(1).max(80),
  })
  .strict();

export const updateSafetyRuleDraftSchema = safetyRuleDraftSchema
  .omit({ version: true })
  .extend({ expectedRevision: z.number().int().positive() })
  .strict();
export const previewSafetyRuleDraftSchema = safetyRuleDraftSchema
  .extend({ expectedRevision: z.number().int().positive() })
  .strict();
export const safetyRuleActionSchema = z
  .object({
    expectedCanonicalHash: z.string().length(64).optional(),
    expectedRevision: z.number().int().positive(),
  })
  .strict();
export const createSafetyRuleVersionSchema = z
  .object({
    expectedRevision: z.number().int().positive(),
    version: z.string().min(1).max(80),
  })
  .strict();
export const listSafetyRulesQuerySchema = z
  .object({
    effectiveAt: z.iso.datetime().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(120).optional(),
    sort: z.enum(['newest', 'effective', 'version']).default('newest'),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
    version: z.string().trim().max(80).optional(),
  })
  .strict();

export type SafetyRuleDraftDto = z.infer<typeof safetyRuleDraftSchema>;
export type UpdateSafetyRuleDraftDto = z.infer<typeof updateSafetyRuleDraftSchema>;
export type PreviewSafetyRuleDraftDto = z.infer<typeof previewSafetyRuleDraftSchema>;
export type SafetyRuleActionDto = z.infer<typeof safetyRuleActionSchema>;
export type CreateSafetyRuleVersionDto = z.infer<typeof createSafetyRuleVersionSchema>;
export type ListSafetyRulesQuery = z.infer<typeof listSafetyRulesQuerySchema>;
