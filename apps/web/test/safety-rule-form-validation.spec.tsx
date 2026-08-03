import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type {
  AdminSafetyRuleSet,
  SafetyRuleDraftInput,
  SafetyRuleInput,
} from '@web/features/admin/api/admin-api';
import { AdminSafetyRuleForm } from '@web/features/admin/components/admin-safety-rule-form';
import { ApiClientError } from '@web/features/auth/api/api-client';

function hardRule(code = 'WIND_LIMIT'): SafetyRuleInput {
  return {
    category: 'WEATHER',
    code,
    condition: {
      evaluator: 'WEATHER_SUSTAINED_WIND_LIMIT',
      schemaVersion: 'safety-rule-schema-v1',
    },
    enabled: true,
    evaluationOrder: 1,
    evidenceRequired: ['measuredValue', 'thresholdValue', 'sourceVersion'],
    isBlocker: true,
    message: 'Đã vượt ngưỡng an toàn.',
    reasonCode: code,
    recommendation: 'Hãy xem lại lộ trình và điều kiện vận hành.',
    severity: 'CRITICAL',
    type: 'HARD_BLOCKER',
  };
}

function penaltyRule(
  overrides: Partial<SafetyRuleInput> = {},
  conditionOverrides: Partial<
    Extract<SafetyRuleInput['condition'], { evaluator: 'FINDING_CODE' | 'BATTERY_CONFIDENCE' }>
  > = {},
): SafetyRuleInput {
  return {
    ...hardRule('WEATHER_PENALTY'),
    condition: {
      aggregation: 'SUM_CAPPED',
      basePenalty: 5,
      evaluator: 'FINDING_CODE',
      findingCodes: ['WEATHER_WARNING'],
      maximumPenalty: 15,
      scaling: { mode: 'FIXED' },
      schemaVersion: 'safety-rule-schema-v1',
      ...conditionOverrides,
    },
    evaluationOrder: 2,
    isBlocker: false,
    type: 'SCORE_PENALTY',
    ...overrides,
  };
}

function ruleSet(rules: readonly SafetyRuleInput[]): AdminSafetyRuleSet {
  return {
    archivedAt: null,
    canonicalHash: 'a'.repeat(64),
    confidencePolicyVersion: 'safety-confidence-mvp-v1',
    counts: {
      blockerCount: rules.filter((rule) => rule.isBlocker).length,
      enabledCount: rules.filter((rule) => rule.enabled).length,
      penaltyCount: rules.filter((rule) => rule.type === 'SCORE_PENALTY').length,
      ruleCount: rules.length,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    description: 'Bản nháp chính sách an toàn.',
    displayName: 'Quy tắc an toàn',
    effectiveFrom: '2030-01-01T00:00:00.000Z',
    effectiveUntil: null,
    id: '41',
    key: 'skyroute-mvp',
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
    publishedAt: null,
    revision: 1,
    rules,
    schemaVersion: 'safety-rule-schema-v1',
    scoreFormulaVersion: 'safety-score-mvp-v1',
    source: 'ADMIN',
    sourceRuleSetId: null,
    sourceVersion: null,
    status: 'DRAFT',
    statusPolicyVersion: 'safety-status-policy-mvp-v1',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 'mvp-v3',
  };
}

function renderForm(
  rules: readonly SafetyRuleInput[],
  options: Readonly<{ serverError?: unknown }> = {},
) {
  const submit = vi.fn<(input: SafetyRuleDraftInput) => void>();
  render(
    <AdminSafetyRuleForm
      initial={ruleSet(rules)}
      pending={false}
      serverError={options.serverError}
      submit={submit}
    />,
  );
  return submit;
}

describe('AdminSafetyRuleForm validation UX', () => {
  it('maps an empty finding-code condition inline, into the summary, and focuses it', () => {
    const submit = renderForm([penaltyRule({}, { findingCodes: [] })]);
    const field = screen.getByLabelText('Mã phát hiện');
    const scrollIntoView = vi.fn();
    Object.defineProperty(field, 'scrollIntoView', { configurable: true, value: scrollIntoView });

    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));

    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Chưa thể lưu bản nháp' })).toBeInTheDocument();
    expect(
      screen.getAllByText('Bộ đánh giá “Mã phát hiện” cần ít nhất một mã phát hiện.'),
    ).toHaveLength(1);
    expect(
      screen.getByRole('button', {
        name: /Quy tắc 1 — Mã phát hiện: Bộ đánh giá “Mã phát hiện” cần ít nhất một mã phát hiện\./,
      }),
    ).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAttribute('aria-describedby', expect.stringContaining('-error'));
    expect(field).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(screen.getByText('1 lỗi cần sửa')).toBeInTheDocument();
  });

  it('renders required rule fields inline without calling the API', () => {
    const submit = renderForm([
      penaltyRule({ code: '', message: '', recommendation: '' }, { findingCodes: ['RAIN'] }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));

    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Mã quy tắc')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Thông báo')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Khuyến nghị')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Hãy nhập mã quy tắc.')).toBeInTheDocument();
    expect(
      screen.getByText('Hãy nhập nội dung thông báo hiển thị cho người dùng.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Hãy nhập nội dung khuyến nghị.')).toBeInTheDocument();
  });

  it('identifies nested errors on rule two without rendering a raw path', () => {
    renderForm([
      hardRule(),
      penaltyRule({ evaluationOrder: 2 }, { basePenalty: 15, findingCodes: [], maximumPenalty: 5 }),
      { ...hardRule('BATTERY_LIMIT'), evaluationOrder: 3 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));

    const findingIssue = screen.getByRole('button', {
      name: /Quy tắc 2 — Mã phát hiện:/,
    });
    expect(screen.getByText('2 lỗi cần sửa')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('rules.1.condition');
    fireEvent.click(findingIssue);
    expect(screen.getByLabelText('Mã phát hiện')).toHaveFocus();
  });

  it('clears a conditional finding-code error when the evaluator changes', () => {
    renderForm([penaltyRule({}, { findingCodes: [] })]);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));

    fireEvent.change(screen.getByLabelText('Bộ đánh giá'), {
      target: { value: 'BATTERY_CONFIDENCE' },
    });

    expect(screen.queryByLabelText('Mã phát hiện')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Chưa thể lưu bản nháp' }),
    ).not.toBeInTheDocument();
  });

  it('marks every duplicated rule code and keeps the save action available', () => {
    const submit = renderForm([hardRule('DUPLICATE'), penaltyRule({ code: 'duplicate' })]);
    const save = screen.getByRole('button', { name: 'Lưu bản nháp' });
    expect(save).toBeEnabled();

    fireEvent.click(save);

    expect(submit).not.toHaveBeenCalled();
    expect(screen.getAllByText('Mã quy tắc này đã được sử dụng trong bản nháp.')).toHaveLength(2);
    expect(
      screen.getAllByRole('button', {
        name: /Mã quy tắc: Mã quy tắc này đã được sử dụng trong bản nháp\./,
      }),
    ).toHaveLength(2);
    expect(screen.getAllByLabelText('Mã quy tắc')).toHaveLength(2);
    for (const input of screen.getAllByLabelText('Mã quy tắc')) {
      expect(input).toHaveAttribute('aria-invalid', 'true');
    }
  });

  it('moves validation state with rule data after reordering', () => {
    renderForm([penaltyRule({ evaluationOrder: 1 }, { findingCodes: [] }), hardRule()]);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));
    expect(screen.getByRole('button', { name: /Quy tắc 1 — Mã phát hiện:/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Di chuyển quy tắc 1 xuống' }));

    expect(screen.getByRole('button', { name: /Quy tắc 2 — Mã phát hiện:/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Quy tắc 1 — Mã phát hiện:/ }),
    ).not.toBeInTheDocument();
  });

  it('maps structured backend validation to the exact field without raw codes', async () => {
    renderForm([penaltyRule()], {
      serverError: new ApiClientError('unsafe backend message', {
        code: 'SAFETY_RULE_VALIDATION_FAILED',
        correlationId: 'request-1',
        fieldErrors: [{ code: 'MISSING_FINDING_CODE', path: 'rules.0.condition.findingCodes' }],
        status: 400,
      }),
    });

    const field = await screen.findByLabelText('Mã phát hiện');
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(document.body.textContent).not.toContain('MISSING_FINDING_CODE');
    expect(document.body.textContent).not.toContain('unsafe backend message');
  });

  it('uses a form-level alert for network errors without marking fields invalid', async () => {
    renderForm([penaltyRule()], { serverError: new TypeError('network unavailable') });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể kết nối với SkyRoute. Hãy kiểm tra kết nối và thử lại.',
    );
    expect(screen.getByLabelText('Mã phát hiện')).not.toHaveAttribute('aria-invalid');
  });

  it('uses a safe form-level fallback for an unknown backend field path', async () => {
    renderForm([penaltyRule()], {
      serverError: new ApiClientError('unsafe backend message', {
        code: 'SAFETY_RULE_VALIDATION_FAILED',
        correlationId: 'request-2',
        fieldErrors: [{ code: 'UNKNOWN_INTERNAL_CODE', path: 'internal.secret' }],
        status: 400,
      }),
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Hãy sửa các lỗi trong quy tắc an toàn rồi thử lại.');
    expect(alert).not.toHaveTextContent('UNKNOWN_INTERNAL_CODE');
    expect(alert).not.toHaveTextContent('internal.secret');
    expect(alert).not.toHaveTextContent('unsafe backend message');
  });

  it('accepts a valid disabled rule and submits exactly once', () => {
    const submit = renderForm([penaltyRule({ enabled: false })]);

    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]?.[0].rules[0].enabled).toBe(false);
  });

  it('locks a valid submission before the pending render reaches the form', () => {
    const submit = renderForm([penaltyRule()]);
    const save = screen.getByRole('button', { name: 'Lưu bản nháp' });

    fireEvent.click(save);
    fireEvent.click(save);

    expect(submit).toHaveBeenCalledTimes(1);
  });
});
