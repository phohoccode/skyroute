import { getValidationIssueMessage } from '@web/content/vi/domain-messages';
import type {
  AdminSafetyRuleStatus,
  SafetyRuleDraftInput,
  SafetyRulePreview,
} from '@web/features/admin/api/admin-api';

export type SafetyRulePublishTarget =
  'effective-period' | 'metadata' | 'policy' | 'preview' | 'rules' | 'save';

export type SafetyRulePublishRequirement = Readonly<{
  action?: Readonly<{ label: string; target: SafetyRulePublishTarget }>;
  description?: string;
  id: string;
  label: string;
  status: 'met' | 'pending' | 'unmet';
}>;

export type SafetyRulePublishEligibility = Readonly<{
  canPublish: boolean;
  primaryNextAction?: SafetyRulePublishRequirement['action'];
  requirements: readonly SafetyRulePublishRequirement[];
}>;

type EligibilityInput = Readonly<{
  canonicalHash: string;
  dirty: boolean;
  draft: SafetyRuleDraftInput;
  preview: SafetyRulePreview | null;
  previewPending: boolean;
  publishPending: boolean;
  status: AdminSafetyRuleStatus;
}>;

function hasValidEffectivePeriod(draft: SafetyRuleDraftInput): boolean {
  const start = new Date(draft.effectiveFrom).getTime();
  const end = draft.effectiveUntil === null ? null : new Date(draft.effectiveUntil).getTime();
  return Number.isFinite(start) && (end === null || (Number.isFinite(end) && end > start));
}

function targetForPath(path: string): SafetyRulePublishTarget {
  if (path.startsWith('rules')) return 'rules';
  if (path.startsWith('effective')) return 'effective-period';
  if (path.startsWith('policy')) return 'policy';
  return 'metadata';
}

export function getSafetyRulePublishEligibility({
  canonicalHash,
  dirty,
  draft,
  preview,
  previewPending,
  publishPending,
  status,
}: EligibilityInput): SafetyRulePublishEligibility {
  const requirements: SafetyRulePublishRequirement[] = [];
  const hasEnabledScoringRule = draft.rules.some(
    (rule) => rule.enabled && rule.type === 'SCORE_PENALTY',
  );
  requirements.push({
    action: hasEnabledScoringRule ? undefined : { label: 'Đi đến phần quy tắc', target: 'rules' },
    description: hasEnabledScoringRule
      ? 'Bản nháp có quy tắc trừ điểm để tính điểm an toàn.'
      : draft.rules.length === 0
        ? 'Bản nháp chưa có quy tắc. Hãy thêm và bật ít nhất một quy tắc trừ điểm.'
        : 'Hãy thêm hoặc chuyển một quy tắc sang loại Trừ điểm và đảm bảo quy tắc đang bật.',
    id: 'scoring-rule',
    label: hasEnabledScoringRule
      ? 'Có quy tắc trừ điểm đang bật.'
      : 'Cần ít nhất một quy tắc trừ điểm đang bật.',
    status: hasEnabledScoringRule ? 'met' : 'unmet',
  });

  const effectivePeriodValid = hasValidEffectivePeriod(draft);
  requirements.push({
    action: effectivePeriodValid
      ? undefined
      : { label: 'Sửa khoảng hiệu lực', target: 'effective-period' },
    description: effectivePeriodValid
      ? 'Thời gian kết thúc để trống hoặc diễn ra sau thời gian bắt đầu.'
      : 'Thời gian bắt đầu phải hợp lệ và thời gian kết thúc phải diễn ra sau thời gian bắt đầu.',
    id: 'effective-period',
    label: effectivePeriodValid ? 'Khoảng hiệu lực hợp lệ.' : 'Khoảng hiệu lực chưa hợp lệ.',
    status: effectivePeriodValid ? 'met' : 'unmet',
  });

  requirements.push({
    action: dirty ? { label: 'Lưu bản nháp', target: 'save' } : undefined,
    description: dirty
      ? 'Bản xem trước chỉ kiểm tra nội dung đã lưu trên máy chủ.'
      : 'Nội dung đang hiển thị đã khớp với bản nháp được lưu.',
    id: 'saved-draft',
    label: dirty ? 'Có thay đổi chưa lưu.' : 'Các thay đổi đã được lưu.',
    status: dirty ? 'unmet' : 'met',
  });

  const previewCurrent =
    !dirty && preview?.previewHash !== null && preview?.previewHash === canonicalHash;
  requirements.push({
    action:
      dirty || previewPending
        ? undefined
        : previewCurrent
          ? undefined
          : {
              label: preview === null ? 'Tạo bản xem trước' : 'Tạo lại bản xem trước',
              target: 'preview',
            },
    description: dirty
      ? 'Hãy lưu bản nháp trước khi tạo bản xem trước mới.'
      : previewPending
        ? 'Hệ thống đang kiểm tra nội dung đã lưu.'
        : preview === null
          ? 'Cần xem trước để máy chủ kiểm tra cấu hình và ghi nhận đúng phiên bản nội dung.'
          : previewCurrent
            ? 'Bản xem trước khớp với nội dung bản nháp đã lưu.'
            : 'Bản nháp đã thay đổi sau lần xem trước gần nhất.',
    id: 'current-preview',
    label: dirty
      ? 'Cần lưu trước khi xem trước.'
      : previewPending
        ? 'Đang tạo bản xem trước.'
        : preview === null
          ? 'Chưa có bản xem trước.'
          : previewCurrent
            ? 'Bản xem trước đã cập nhật.'
            : 'Bản xem trước không còn khớp với bản nháp.',
    status: previewPending ? 'pending' : previewCurrent ? 'met' : 'unmet',
  });

  if (!previewCurrent || preview === null) {
    requirements.push({
      description: 'Kết quả kiểm tra sẽ có sau khi bản xem trước khớp với bản nháp đã lưu.',
      id: 'server-validation',
      label: 'Chờ kiểm tra cấu hình từ máy chủ.',
      status: 'pending',
    });
  } else if (preview.validation.valid) {
    requirements.push({
      description: 'Máy chủ không phát hiện lỗi cấu hình chặn phát hành trong bản xem trước này.',
      id: 'server-validation',
      label: 'Bản xem trước không có lỗi cấu hình.',
      status: 'met',
    });
  } else {
    requirements.push(
      ...preview.validation.errors.map((issue, index) => ({
        action: {
          label: issue.path.startsWith('rules') ? 'Sửa quy tắc' : 'Sửa trường liên quan',
          target: targetForPath(issue.path),
        },
        description: `Trường cần kiểm tra: ${issue.path}.`,
        id: `validation-${issue.path}-${index}`,
        label: getValidationIssueMessage(issue.code),
        status: 'unmet' as const,
      })),
    );
  }

  const canPublish =
    status === 'DRAFT' &&
    !previewPending &&
    !publishPending &&
    previewCurrent &&
    preview?.validation.publishable === true &&
    requirements.every((requirement) => requirement.status === 'met');
  return {
    canPublish,
    primaryNextAction: requirements.find(
      (requirement) => requirement.status === 'unmet' && requirement.action !== undefined,
    )?.action,
    requirements,
  };
}
