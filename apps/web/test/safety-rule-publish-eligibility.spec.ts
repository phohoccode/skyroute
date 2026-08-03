import { describe, expect, it } from 'vitest';

import type { SafetyRuleDraftInput, SafetyRulePreview } from '@web/features/admin/api/admin-api';
import { getSafetyRulePublishEligibility } from '@web/features/admin/presentation/safety-rule-publish-eligibility';

const canonicalHash = 'a'.repeat(64);
const scoringRule = {
  category: 'WEATHER' as const,
  code: 'WEATHER_PENALTY',
  condition: {
    aggregation: 'SUM_CAPPED' as const,
    basePenalty: 5,
    evaluator: 'FINDING_CODE' as const,
    findingCodes: ['WEATHER_WARNING'],
    maximumPenalty: 15,
    scaling: { mode: 'FIXED' as const },
    schemaVersion: 'safety-rule-schema-v1',
  },
  enabled: true,
  evaluationOrder: 1,
  evidenceRequired: ['sourceVersion'] as const,
  isBlocker: false,
  message: 'Weather warning.',
  reasonCode: 'WEATHER_WARNING',
  recommendation: 'Review the weather.',
  severity: 'WARNING' as const,
  type: 'SCORE_PENALTY' as const,
};
const draft: SafetyRuleDraftInput = {
  confidencePolicyVersion: 'confidence-v1',
  description: 'Policy',
  displayName: 'Safety policy',
  effectiveFrom: '2026-01-01T00:00:00.000Z',
  effectiveUntil: null,
  policyConfig: {
    baseScore: 100,
    categoryCaps: {
      BATTERY: 15,
      DATA_QUALITY: 15,
      RESTRICTED_ZONE: 35,
      SYSTEM: 15,
      TERRAIN: 30,
      WEATHER: 35,
    },
    minimumConfidence: 80,
    minimumScore: 80,
  },
  rules: [scoringRule],
  schemaVersion: 'safety-rule-schema-v1',
  scoreFormulaVersion: 'score-v1',
  statusPolicyVersion: 'status-v1',
  version: 'mvp-v2',
};
const preview: SafetyRulePreview = {
  baseVersion: 'mvp-v1',
  diff: { addedRules: [], changedRules: [], items: [], removedRules: [] },
  previewHash: canonicalHash,
  validation: { errors: [], publishable: true, valid: true, warnings: [] },
};

function eligibility(
  overrides: Partial<Parameters<typeof getSafetyRulePublishEligibility>[0]> = {},
) {
  return getSafetyRulePublishEligibility({
    canonicalHash,
    dirty: false,
    draft,
    preview,
    previewPending: false,
    publishPending: false,
    status: 'DRAFT',
    ...overrides,
  });
}

describe('safety rule publish eligibility', () => {
  it('enables publishing only when the saved preview and server validation are current', () => {
    const result = eligibility();

    expect(result.canPublish).toBe(true);
    expect(result.requirements.every((requirement) => requirement.status === 'met')).toBe(true);
  });

  it('explains an empty draft and points to the rule editor', () => {
    const result = eligibility({ draft: { ...draft, rules: [] }, preview: null });

    expect(result.canPublish).toBe(false);
    expect(result.requirements.find(({ id }) => id === 'scoring-rule')).toMatchObject({
      action: { target: 'rules' },
      status: 'unmet',
    });
    expect(result.requirements.map(({ description }) => description).join(' ')).toContain(
      'Bản nháp chưa có quy tắc',
    );
  });

  it('requires saving local changes before previewing or publishing', () => {
    const result = eligibility({ dirty: true });

    expect(result.canPublish).toBe(false);
    expect(result.primaryNextAction).toEqual({ label: 'Lưu bản nháp', target: 'save' });
    expect(result.requirements.find(({ id }) => id === 'saved-draft')?.status).toBe('unmet');
  });

  it('distinguishes a missing preview from an outdated preview', () => {
    const missing = eligibility({ preview: null });
    const outdated = eligibility({ preview: { ...preview, previewHash: 'b'.repeat(64) } });

    expect(missing.requirements.find(({ id }) => id === 'current-preview')).toMatchObject({
      action: { label: 'Tạo bản xem trước', target: 'preview' },
      status: 'unmet',
    });
    expect(outdated.requirements.find(({ id }) => id === 'current-preview')).toMatchObject({
      action: { label: 'Tạo lại bản xem trước', target: 'preview' },
      status: 'unmet',
    });
  });

  it('maps backend validation codes to safe Vietnamese guidance and field targets', () => {
    const result = eligibility({
      preview: {
        ...preview,
        validation: {
          errors: [
            {
              code: 'INVALID_EFFECTIVE_WINDOW',
              message: 'raw backend message',
              path: 'effectiveUntil',
            },
          ],
          publishable: false,
          valid: false,
          warnings: [],
        },
      },
    });
    const validation = result.requirements.find(({ id }) => id.startsWith('validation-'));

    expect(result.canPublish).toBe(false);
    expect(validation).toMatchObject({
      action: { target: 'effective-period' },
      label: 'Khoảng thời gian hiệu lực không hợp lệ.',
      status: 'unmet',
    });
    expect(JSON.stringify(result)).not.toContain('raw backend message');
    expect(JSON.stringify(result)).not.toContain('INVALID_EFFECTIVE_WINDOW');
  });

  it('rejects invalid effective periods before a new preview is requested', () => {
    const result = eligibility({
      draft: { ...draft, effectiveUntil: '2025-12-31T00:00:00.000Z' },
    });

    expect(result.canPublish).toBe(false);
    expect(result.requirements.find(({ id }) => id === 'effective-period')).toMatchObject({
      action: { target: 'effective-period' },
      status: 'unmet',
    });
  });

  it('keeps publishing disabled while preview or publish mutations are pending', () => {
    expect(eligibility({ previewPending: true }).canPublish).toBe(false);
    expect(eligibility({ publishPending: true }).canPublish).toBe(false);
  });
});
