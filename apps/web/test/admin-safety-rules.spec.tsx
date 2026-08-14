import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminSafetyRuleDetailPage } from '@web/features/admin/components/admin-safety-rule-detail-page';
import { AdminSafetyRulesPage } from '@web/features/admin/components/admin-safety-rules-page';
import type { AdminSafetyRuleSet } from '@web/features/admin/api/admin-api';

const request = vi.fn();
vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request,
    state: {
      status: 'authenticated',
      user: { displayName: 'Admin', email: 'admin@example.test', id: '99', role: 'ADMIN' },
    },
  }),
}));

const rule = {
  category: 'WEATHER' as const,
  code: 'WIND_LIMIT',
  condition: {
    evaluator: 'WEATHER_SUSTAINED_WIND_LIMIT' as const,
    schemaVersion: 'safety-rule-schema-v1',
  },
  enabled: true,
  evaluationOrder: 1,
  evidenceRequired: ['measuredValue', 'thresholdValue', 'sourceVersion'] as const,
  isBlocker: true,
  message: 'Wind exceeds the aircraft limit.',
  reasonCode: 'WIND_LIMIT',
  recommendation: 'Delay the flight.',
  severity: 'CRITICAL' as const,
  type: 'HARD_BLOCKER' as const,
};
const ruleSet = {
  archivedAt: null,
  canonicalHash: 'a'.repeat(64),
  confidencePolicyVersion: 'confidence-v1',
  counts: { blockerCount: 1, enabledCount: 1, penaltyCount: 1, ruleCount: 2 },
  createdAt: '2026-01-01T00:00:00.000Z',
  description: 'MVP policy',
  displayName: 'SkyRoute safety policy',
  effectiveFrom: '2026-01-01T00:00:00.000Z',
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
  revision: 2,
  rules: [
    rule,
    {
      ...rule,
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
      evaluationOrder: 2,
      isBlocker: false,
      type: 'SCORE_PENALTY' as const,
    },
  ],
  schemaVersion: 'safety-rule-schema-v1',
  scoreFormulaVersion: 'score-v1',
  source: 'ADMIN',
  sourceRuleSetId: '40',
  sourceVersion: 'mvp-v1',
  status: 'DRAFT' as const,
  statusPolicyVersion: 'status-v1',
  updatedAt: '2026-01-02T00:00:00.000Z',
  version: 'mvp-v2',
};

function renderPage(children: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

describe('Admin safety rule management', () => {
  beforeEach(() => request.mockReset());

  it('renders server-side lifecycle filters and compact list metadata', async () => {
    request.mockResolvedValue({
      items: [{ ...ruleSet, rules: undefined }],
      page: 1,
      pageSize: 25,
      total: 1,
    });
    renderPage(<AdminSafetyRulesPage />);

    expect((await screen.findAllByText('SkyRoute safety policy')).length).toBe(2);
    expect(screen.getAllByText('Phiên bản mvp-v2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bản nháp').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Lọc theo vòng đời'), { target: { value: 'DRAFT' } });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('status=DRAFT'))).toBe(true),
    );
    expect(
      request.mock.calls.every(
        ([, init]) =>
          init === undefined || (init.method === undefined && init.signal instanceof AbortSignal),
      ),
    ).toBe(true);
  });

  it('requires a current preview hash and sends that exact hash when publishing', async () => {
    let current: AdminSafetyRuleSet = ruleSet;
    request.mockImplementation((path?: string, init?: RequestInit) => {
      if (path === undefined) return Promise.resolve(current);
      if (path === '/admin/safety-rules/41' && init === undefined) return Promise.resolve(current);
      if (path.endsWith('/actions/preview'))
        return Promise.resolve({
          baseVersion: 'mvp-v1',
          diff: {
            addedRules: ['WEATHER_PENALTY'],
            changedRules: [],
            items: [
              {
                after: 80,
                before: 75,
                changeType: 'CHANGED',
                impact: 'HIGH',
                path: 'policyConfig.minimumScore',
                warning: 'This change can alter new analysis outcomes.',
              },
            ],
            removedRules: [],
          },
          previewHash: ruleSet.canonicalHash,
          validation: { errors: [], publishable: true, valid: true, warnings: [] },
        });
      if (path.endsWith('/actions/publish')) {
        current = {
          ...ruleSet,
          publishedAt: '2026-01-02T01:00:00.000Z',
          revision: 3,
          status: 'PUBLISHED',
        };
        return Promise.resolve(current);
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    renderPage(<AdminSafetyRuleDetailPage ruleSetId="41" />);

    expect((await screen.findAllByText('Tên hiển thị')).length).toBeGreaterThan(0);
    expect(screen.getByText('Mã bộ:')).toBeInTheDocument();
    expect(screen.getByText('Phiên bản:')).toBeInTheDocument();
    expect(screen.getByText('skyroute-mvp')).toBeInTheDocument();

    const publish = await screen.findByRole('button', { name: 'Phát hành' });
    expect(publish).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước và kiểm tra' }));
    expect(await screen.findByText('policyConfig.minimumScore')).toBeInTheDocument();
    expect(publish).toBeEnabled();
    fireEvent.click(publish);
    fireEvent.click(screen.getByRole('button', { name: 'Xuất bản quy tắc' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/admin/safety-rules/41/actions/publish',
        expect.objectContaining({
          body: JSON.stringify({
            expectedCanonicalHash: ruleSet.canonicalHash,
            expectedRevision: 2,
          }),
          method: 'POST',
        }),
      ),
    );
    expect(await screen.findByText('Đã phát hành')).toBeInTheDocument();
    expect(
      screen.getByText(/Phiên bản đã phát hành hoặc lưu trữ không thể chỉnh sửa/),
    ).toBeInTheDocument();
  });

  it('shows actionable publish requirements and contextual workflow help', async () => {
    request.mockResolvedValue({
      ...ruleSet,
      counts: { blockerCount: 1, enabledCount: 1, penaltyCount: 0, ruleCount: 1 },
      rules: [rule],
    });
    renderPage(<AdminSafetyRuleDetailPage ruleSetId="41" />);

    const publish = await screen.findByRole('button', { name: 'Phát hành' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAttribute('aria-describedby', 'safety-rule-publish-requirements');
    expect(screen.getByRole('heading', { name: 'Điều kiện phát hành' })).toBeInTheDocument();
    expect(screen.getByText('Cần ít nhất một quy tắc trừ điểm đang bật.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đi đến phần quy tắc' }));
    expect(screen.getByRole('button', { name: 'Thêm quy tắc' })).toHaveFocus();
    expect(screen.queryByText('NO_SCORING_RULES')).not.toBeInTheDocument();

    const help = screen.getByRole('button', { name: 'Hướng dẫn' });
    fireEvent.click(help);
    expect(
      screen.getByRole('heading', { name: 'Hướng dẫn quản lý quy tắc an toàn' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Vòng đời một phiên bản')).toBeInTheDocument();
    expect(screen.getByText('Vì sao nút Phát hành bị khóa?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
    await waitFor(() => expect(help).toHaveFocus());
    fireEvent.click(help);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Hướng dẫn quản lý quy tắc an toàn' }),
      ).not.toBeInTheDocument(),
    );
    expect(help).toHaveFocus();
  });

  it('blocks preview for unsaved form changes and lets the checklist submit the draft', async () => {
    request.mockImplementation((path?: string, init?: RequestInit) => {
      if (path === undefined) return Promise.resolve(ruleSet);
      if (path === '/admin/safety-rules/41' && init === undefined) return Promise.resolve(ruleSet);
      if (path === '/admin/safety-rules/41' && init?.method === 'PATCH')
        return Promise.resolve({
          ...ruleSet,
          canonicalHash: 'b'.repeat(64),
          displayName: 'Updated safety policy',
          revision: 3,
        });
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    renderPage(<AdminSafetyRuleDetailPage ruleSetId="41" />);

    const name = await screen.findByLabelText('Tên hiển thị');
    fireEvent.change(name, { target: { value: 'Updated safety policy' } });
    expect(await screen.findByText('Có thay đổi chưa lưu.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem trước và kiểm tra' })).toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Lưu bản nháp' })[0]!);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/admin/safety-rules/41',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
  });

  it('loads the backend-owned finding catalog for the draft editor', async () => {
    request.mockImplementation((path?: string) => {
      if (path === undefined) return Promise.resolve(ruleSet);
      if (path === '/admin/safety-rules/finding-catalog')
        return Promise.resolve({
          items: [
            {
              blocksReady: false,
              category: 'WEATHER',
              code: 'WEATHER_WIND_LIMIT_APPROACHING',
              defaultReasonCode: 'WIND_APPROACHES_DRONE_LIMIT',
              producer: 'WEATHER',
              scoringEligible: true,
              status: 'ACTIVE',
            },
          ],
          schemaVersion: 'safety-finding-catalog-v1',
        });
      if (path === '/admin/safety-rules/41') return Promise.resolve(ruleSet);
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    renderPage(<AdminSafetyRuleDetailPage ruleSetId="41" />);

    expect(
      await screen.findByRole('checkbox', { name: /Gió đang tiến gần giới hạn gió hiệu dụng/ }),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/admin/safety-rules/finding-catalog');
  });
});
