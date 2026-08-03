import { z } from 'zod';

import { getValidationIssueMessage } from '@web/content/vi/domain-messages';
import type { SafetyRuleDraftInput } from '@web/features/admin/api/admin-api';
import { ApiClientError } from '@web/features/auth/api/api-client';

const categories = [
  'RESTRICTED_ZONE',
  'WEATHER',
  'TERRAIN',
  'BATTERY',
  'DATA_QUALITY',
  'SYSTEM',
] as const;

const evidenceFields = [
  'location',
  'measuredValue',
  'sourceVersion',
  'thresholdValue',
  'timeline',
] as const;

const scalingSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('FIXED') }).strict(),
  z
    .object({
      lowerBound: z.number().finite(),
      mode: z.literal('LINEAR_RATIO'),
      upperBound: z.number().finite(),
    })
    .strict()
    .refine((scaling) => scaling.lowerBound < scaling.upperBound, {
      message: 'Ngưỡng dưới phải nhỏ hơn ngưỡng trên.',
    }),
  z
    .object({
      mode: z.literal('TIERED'),
      tiers: z
        .array(
          z
            .object({ minimum: z.number().finite(), points: z.number().finite() })
            .strict()
            .refine((tier) => tier.points >= 0, {
              message: 'Điểm trừ theo bậc phải lớn hơn hoặc bằng 0.',
            }),
        )
        .max(20),
    })
    .strict(),
  z
    .object({ maximumOccurrences: z.number().int(), mode: z.literal('COUNT_CAPPED') })
    .strict()
    .refine((scaling) => scaling.maximumOccurrences >= 1, {
      message: 'Số lần tối đa phải là số nguyên dương.',
    }),
  z.object({ mode: z.literal('DATA_QUALITY') }).strict(),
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

const penaltyConditionSchema = z
  .object({
    aggregation: z.enum(['MAXIMUM', 'SUM_CAPPED', 'COUNT_CAPPED']),
    basePenalty: z.number().finite('Điểm trừ cơ sở phải là một số hợp lệ.'),
    evaluator: z.enum(['BATTERY_CONFIDENCE', 'FINDING_CODE']),
    findingCodes: z
      .array(z.string().trim().min(1, 'Mã phát hiện không được để trống.').max(120))
      .max(50, 'Mỗi quy tắc được dùng tối đa 50 mã phát hiện.')
      .optional(),
    maximumPenalty: z.number().finite('Điểm trừ tối đa phải là một số hợp lệ.'),
    scaling: scalingSchema,
    schemaVersion: z.string().min(1).max(80),
  })
  .strict();

const ruleSchema = z
  .object({
    category: z.enum(categories),
    code: z
      .string()
      .trim()
      .min(1, 'Hãy nhập mã quy tắc.')
      .max(120, 'Mã quy tắc không được vượt quá 120 ký tự.'),
    condition: z.union([hardConditionSchema, penaltyConditionSchema]),
    enabled: z.boolean(),
    evaluationOrder: z.number().int().nonnegative(),
    evidenceRequired: z.array(z.enum(evidenceFields)).max(10),
    isBlocker: z.boolean(),
    message: z
      .string()
      .trim()
      .min(1, 'Hãy nhập nội dung thông báo hiển thị cho người dùng.')
      .max(300),
    reasonCode: z.string().trim().min(1, 'Hãy nhập mã lý do.').max(120),
    recommendation: z.string().trim().min(1, 'Hãy nhập nội dung khuyến nghị.').max(400),
    severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
    type: z.enum(['HARD_BLOCKER', 'NON_BLOCKING', 'DATA_QUALITY', 'SCORE_PENALTY']),
  })
  .strict();

const percentSchema = z
  .number()
  .finite('Giá trị phải là một số hợp lệ.')
  .min(0, 'Giá trị phải từ 0 đến 100.')
  .max(100, 'Giá trị phải từ 0 đến 100.');

export const safetyRuleDraftClientSchema = z
  .object({
    confidencePolicyVersion: z.string().min(1).max(80),
    description: z.string().trim().min(1, 'Hãy nhập mô tả bản nháp.').max(5000),
    displayName: z.string().trim().min(1, 'Hãy nhập tên hiển thị.').max(160),
    effectiveFrom: z.iso.datetime({ error: 'Hãy chọn thời điểm bắt đầu hợp lệ.' }),
    effectiveUntil: z.iso.datetime({ error: 'Hãy chọn thời điểm kết thúc hợp lệ.' }).nullable(),
    policyConfig: z
      .object({
        baseScore: percentSchema,
        categoryCaps: z
          .object({
            BATTERY: percentSchema,
            DATA_QUALITY: percentSchema,
            RESTRICTED_ZONE: percentSchema,
            SYSTEM: percentSchema,
            TERRAIN: percentSchema,
            WEATHER: percentSchema,
          })
          .strict(),
        minimumConfidence: percentSchema,
        minimumScore: percentSchema,
      })
      .strict(),
    rules: z.array(ruleSchema).max(200),
    schemaVersion: z.string().min(1).max(80),
    scoreFormulaVersion: z.string().min(1).max(80),
    statusPolicyVersion: z.string().min(1).max(80),
    version: z.string().trim().min(1, 'Hãy nhập phiên bản.').max(80),
  })
  .strict()
  .superRefine((draft, context) => {
    if (
      draft.effectiveUntil !== null &&
      new Date(draft.effectiveUntil) <= new Date(draft.effectiveFrom)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
        path: ['effectiveUntil'],
      });
    }

    const codeIndexes = new Map<string, number[]>();
    const orderIndexes = new Map<number, number[]>();
    draft.rules.forEach((rule, index) => {
      const normalizedCode = rule.code.trim().toUpperCase();
      codeIndexes.set(normalizedCode, [...(codeIndexes.get(normalizedCode) ?? []), index]);
      orderIndexes.set(rule.evaluationOrder, [
        ...(orderIndexes.get(rule.evaluationOrder) ?? []),
        index,
      ]);

      if (rule.type === 'HARD_BLOCKER' && !rule.isBlocker) {
        context.addIssue({
          code: 'custom',
          message: 'Quy tắc chặn bắt buộc phải giữ trạng thái chặn.',
          path: ['rules', index, 'isBlocker'],
        });
      }
      if (rule.type === 'SCORE_PENALTY' && rule.isBlocker) {
        context.addIssue({
          code: 'custom',
          message: 'Quy tắc trừ điểm không thể là vấn đề chặn.',
          path: ['rules', index, 'isBlocker'],
        });
      }
      if (rule.condition.schemaVersion !== draft.schemaVersion) {
        context.addIssue({
          code: 'custom',
          message: 'Phiên bản cấu trúc của quy tắc chưa khớp với bản nháp.',
          path: ['rules', index, 'condition', 'schemaVersion'],
        });
      }
      if (rule.type === 'HARD_BLOCKER' && 'basePenalty' in rule.condition) {
        context.addIssue({
          code: 'custom',
          message: 'Bộ đánh giá này không phù hợp với quy tắc chặn.',
          path: ['rules', index, 'condition'],
        });
      }
      if (rule.type !== 'SCORE_PENALTY') return;
      if (!('basePenalty' in rule.condition)) {
        context.addIssue({
          code: 'custom',
          message: 'Cấu hình quy tắc trừ điểm chưa đầy đủ.',
          path: ['rules', index, 'condition'],
        });
        return;
      }

      if (rule.condition.basePenalty < 0) {
        context.addIssue({
          code: 'custom',
          message: 'Điểm trừ cơ sở phải lớn hơn hoặc bằng 0.',
          path: ['rules', index, 'condition', 'basePenalty'],
        });
      }
      if (
        rule.condition.maximumPenalty < 0 ||
        rule.condition.maximumPenalty < rule.condition.basePenalty
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Điểm trừ tối đa phải lớn hơn hoặc bằng điểm trừ cơ sở.',
          path: ['rules', index, 'condition', 'maximumPenalty'],
        });
      }
      if (
        rule.condition.evaluator === 'FINDING_CODE' &&
        (rule.condition.findingCodes?.length ?? 0) === 0
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Bộ đánh giá “Mã phát hiện” cần ít nhất một mã phát hiện.',
          path: ['rules', index, 'condition', 'findingCodes'],
        });
      }
    });

    for (const indexes of codeIndexes.values()) {
      if (indexes.length < 2) continue;
      for (const index of indexes) {
        context.addIssue({
          code: 'custom',
          message: 'Mã quy tắc này đã được sử dụng trong bản nháp.',
          path: ['rules', index, 'code'],
        });
      }
    }
    for (const indexes of orderIndexes.values()) {
      if (indexes.length < 2) continue;
      for (const index of indexes) {
        context.addIssue({
          code: 'custom',
          message: 'Thứ tự đánh giá phải là duy nhất trong bản nháp.',
          path: ['rules', index, 'evaluationOrder'],
        });
      }
    }
  });

export type SafetyRuleFormIssue = Readonly<{
  fieldLabel: string;
  id: string;
  message: string;
  path?: string;
  ruleIndex?: number;
  severity: 'error';
  source: 'client' | 'server';
}>;

const topLevelLabels: Readonly<Record<string, string>> = {
  confidencePolicyVersion: 'Phiên bản chính sách mức tin cậy',
  description: 'Mô tả',
  displayName: 'Tên hiển thị',
  effectiveFrom: 'Có hiệu lực từ',
  effectiveUntil: 'Có hiệu lực đến',
  schemaVersion: 'Phiên bản cấu trúc',
  scoreFormulaVersion: 'Phiên bản công thức điểm',
  statusPolicyVersion: 'Phiên bản chính sách trạng thái',
  version: 'Phiên bản',
};

const ruleFieldLabels: Readonly<Record<string, string>> = {
  category: 'Danh mục',
  code: 'Mã quy tắc',
  condition: 'Cấu hình bộ đánh giá',
  'condition.basePenalty': 'Điểm trừ cơ sở',
  'condition.evaluator': 'Bộ đánh giá',
  'condition.findingCodes': 'Mã phát hiện',
  'condition.maximumPenalty': 'Điểm trừ tối đa',
  'condition.scaling': 'Cấu hình mức phạt',
  'condition.schemaVersion': 'Phiên bản cấu trúc quy tắc',
  enabled: 'Trạng thái bật',
  evaluationOrder: 'Thứ tự đánh giá',
  evidenceRequired: 'Dữ liệu bằng chứng',
  isBlocker: 'Trạng thái chặn',
  message: 'Thông báo',
  reasonCode: 'Mã lý do',
  recommendation: 'Khuyến nghị',
  severity: 'Mức độ',
  type: 'Loại quy tắc',
};

function normalizePath(path: string): string {
  const dotted = path.replaceAll(/\[(\d+)\]/g, '.$1').replace(/^\./, '');
  return dotted.replace(/(rules\.\d+\.condition\.findingCodes)\.\d+$/, '$1');
}

function pathLabel(path: string): Readonly<{ fieldLabel: string; ruleIndex?: number }> | null {
  const normalized = normalizePath(path);
  const ruleMatch = /^rules\.(\d+)(?:\.(.+))?$/.exec(normalized);
  if (ruleMatch !== null) {
    const ruleIndex = Number(ruleMatch[1]);
    const relativePath = ruleMatch[2] ?? '';
    const fieldLabel =
      ruleFieldLabels[relativePath] ??
      (relativePath.startsWith('condition.scaling')
        ? ruleFieldLabels['condition.scaling']
        : relativePath.startsWith('evidenceRequired')
          ? ruleFieldLabels.evidenceRequired
          : relativePath.length === 0
            ? 'Cấu hình quy tắc'
            : null);
    return fieldLabel === null ? null : { fieldLabel, ruleIndex };
  }
  if (normalized.startsWith('policyConfig.categoryCaps.')) {
    return { fieldLabel: 'Giới hạn điểm theo danh mục' };
  }
  if (normalized === 'policyConfig.baseScore') return { fieldLabel: 'Điểm cơ sở' };
  if (normalized === 'policyConfig.minimumScore') return { fieldLabel: 'Điểm tối thiểu' };
  if (normalized === 'policyConfig.minimumConfidence')
    return { fieldLabel: 'Mức tin cậy tối thiểu' };
  const fieldLabel = topLevelLabels[normalized];
  return fieldLabel === undefined ? null : { fieldLabel };
}

function issuePath(path: readonly PropertyKey[]): string {
  return normalizePath(path.map(String).join('.'));
}

export function validateSafetyRuleDraft(
  input: SafetyRuleDraftInput,
  options: Readonly<{
    legacyReasonCodes?: ReadonlySet<string>;
    legacyRuleCodes?: ReadonlySet<string>;
  }> = {},
): readonly SafetyRuleFormIssue[] {
  const result = safetyRuleDraftClientSchema.safeParse(input);
  const schemaIssues = result.success ? [] : result.error.issues;
  const issues = schemaIssues.flatMap((issue, index) => {
    const path = issuePath(issue.path);
    const label = pathLabel(path);
    if (label === null) return [];
    return [
      {
        ...label,
        id: `client-${path}-${index}`,
        message: issue.message,
        path,
        severity: 'error' as const,
        source: 'client' as const,
      },
    ];
  });
  const technicalCodePattern = /^[A-Za-z][A-Za-z0-9_]*$/;
  input.rules.forEach((rule, index) => {
    if (
      rule.code.trim().length > 0 &&
      !technicalCodePattern.test(rule.code.trim()) &&
      !options.legacyRuleCodes?.has(rule.code)
    ) {
      issues.push({
        fieldLabel: 'Mã quy tắc',
        id: `client-rules.${index}.code-format`,
        message: 'Mã quy tắc chỉ dùng chữ cái, chữ số và dấu gạch dưới.',
        path: `rules.${index}.code`,
        ruleIndex: index,
        severity: 'error',
        source: 'client',
      });
    }
    if (
      rule.reasonCode.trim().length > 0 &&
      !technicalCodePattern.test(rule.reasonCode.trim()) &&
      !options.legacyReasonCodes?.has(rule.reasonCode)
    ) {
      issues.push({
        fieldLabel: 'Mã lý do',
        id: `client-rules.${index}.reasonCode-format`,
        message: 'Mã lý do chỉ dùng chữ cái, chữ số và dấu gạch dưới.',
        path: `rules.${index}.reasonCode`,
        ruleIndex: index,
        severity: 'error',
        source: 'client',
      });
    }
  });
  return issues;
}

export function getSafetyRuleServerIssues(
  error: unknown,
): Readonly<{ issues: readonly SafetyRuleFormIssue[]; unmapped: boolean }> {
  if (!(error instanceof ApiClientError) || error.options.code !== 'SAFETY_RULE_VALIDATION_FAILED')
    return { issues: [], unmapped: false };
  const fieldErrors = error.options.fieldErrors ?? [];
  let unmapped = fieldErrors.length === 0;
  const issues = fieldErrors.flatMap((fieldError, index) => {
    const path = normalizePath(fieldError.path);
    const label = pathLabel(path);
    if (label === null) {
      unmapped = true;
      return [];
    }
    return [
      {
        ...label,
        id: `server-${path}-${index}`,
        message: getValidationIssueMessage(fieldError.code),
        path,
        severity: 'error' as const,
        source: 'server' as const,
      },
    ];
  });
  return { issues, unmapped };
}

export function getSafetyRuleIssueSummary(issue: SafetyRuleFormIssue): string {
  return issue.ruleIndex === undefined
    ? `${issue.fieldLabel}: ${issue.message}`
    : `Quy tắc ${issue.ruleIndex + 1} — ${issue.fieldLabel}: ${issue.message}`;
}

export function getSafetyRulePathLabel(path: string): string {
  const label = pathLabel(normalizePath(path));
  if (label === null) return 'Nội dung quy tắc';
  return label.ruleIndex === undefined
    ? label.fieldLabel
    : `Quy tắc ${label.ruleIndex + 1} - ${label.fieldLabel}`;
}

export function safetyRuleFieldId(path: string): string {
  return `safety-rule-field-${normalizePath(path).replaceAll(/[^a-zA-Z0-9_-]/g, '-')}`;
}

export function issueMatchesPath(issue: SafetyRuleFormIssue, path: string): boolean {
  const normalized = normalizePath(path);
  return issue.path === normalized || issue.path?.startsWith(`${normalized}.`) === true;
}
