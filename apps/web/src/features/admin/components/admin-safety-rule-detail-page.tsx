'use client';

import {
  ArrowLeft,
  Archive,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  Copy,
  CopyPlus,
  Eye,
  Send,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  archiveAdminSafetyRule,
  createAdminSafetyRuleVersion,
  getAdminSafetyFindingCatalog,
  getAdminErrorMessage,
  getAdminFieldError,
  getAdminSafetyRule,
  previewAdminSafetyRule,
  publishAdminSafetyRule,
  updateAdminSafetyRule,
  type AdminSafetyRuleSet,
  type SafetyRuleDraftInput,
  type SafetyRulePreview,
} from '@web/features/admin/api/admin-api';
import {
  AdminSafetyRuleForm,
  type SafetyRuleDraftFormState,
} from '@web/features/admin/components/admin-safety-rule-form';
import {
  buttonClass,
  cautionButtonClass,
  EffectiveWindowBadge,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { FormField } from '@web/components/shared/form-validation';
import { getSafetyRulePathLabel } from '@web/features/admin/validation/safety-rule-draft';
import { getValidationIssueMessage } from '@web/content/vi/domain-messages';
import { getStatusLabel } from '@web/content/vi/common';
import {
  getSafetyRuleCategoryLabel,
  getSafetyRuleEvaluatorLabel,
  getSafetyRuleTypeLabel,
} from '@web/features/admin/presentation/admin-code-presentations';
import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { AdminHelpDialog } from '@web/components/shared/admin-help-dialog';
import { SafetyRuleHelpContent } from '@web/features/admin/components/safety-rule-help-content';
import {
  getSafetyRulePublishEligibility,
  type SafetyRulePublishEligibility,
  type SafetyRulePublishTarget,
} from '@web/features/admin/presentation/safety-rule-publish-eligibility';
import { safetyRuleFieldId } from '@web/features/admin/validation/safety-rule-draft';

type Action = 'archive' | 'publish' | 'version' | null;
const safetyRuleFormId = 'safety-rule-draft-form';
const publishRequirementsId = 'safety-rule-publish-requirements';

function draftInput(value: AdminSafetyRuleSet): SafetyRuleDraftInput {
  return {
    confidencePolicyVersion: value.confidencePolicyVersion,
    description: value.description,
    displayName: value.displayName,
    effectiveFrom: value.effectiveFrom,
    effectiveUntil: value.effectiveUntil,
    policyConfig: value.policyConfig,
    rules: value.rules ?? [],
    schemaVersion: value.schemaVersion,
    scoreFormulaVersion: value.scoreFormulaVersion,
    statusPolicyVersion: value.statusPolicyVersion,
    version: value.version,
  };
}

export function AdminSafetyRuleDetailPage({ ruleSetId }: Readonly<{ ruleSetId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action>(null);
  const [newVersion, setNewVersion] = useState('');
  const newVersionError =
    newVersion.trim().length === 0
      ? 'Nhập tên phiên bản mới.'
      : newVersion.length > 80
        ? 'Tên phiên bản không được dài quá 80 ký tự.'
        : undefined;
  const [preview, setPreview] = useState<SafetyRulePreview | null>(null);
  const [draftState, setDraftState] = useState<SafetyRuleDraftFormState | null>(null);
  const ruleSet = useQuery({
    queryFn: () => getAdminSafetyRule(request, ruleSetId),
    queryKey: adminKeys.safetyRule(ruleSetId),
  });
  const findingCatalog = useQuery({
    queryFn: () => getAdminSafetyFindingCatalog(request),
    queryKey: adminKeys.safetyFindingCatalog(),
  });
  const refresh = async (value: AdminSafetyRuleSet) => {
    setPreview(null);
    setDraftState({ dirty: false, input: draftInput(value) });
    queryClient.setQueryData(adminKeys.safetyRule(ruleSetId), value);
    await queryClient.invalidateQueries({ queryKey: adminKeys.safetyRules() });
  };
  const update = useMutation({
    mutationFn: ({
      current,
      input,
    }: Readonly<{ current: AdminSafetyRuleSet; input: SafetyRuleDraftInput }>) =>
      updateAdminSafetyRule(request, current, input),
    onSuccess: refresh,
  });
  const previewMutation = useMutation({
    mutationFn: (current: AdminSafetyRuleSet) =>
      previewAdminSafetyRule(request, current, draftInput(current)),
    onSuccess: setPreview,
  });
  const lifecycle = useMutation({
    mutationFn: ({
      current,
      selected,
    }: Readonly<{ current: AdminSafetyRuleSet; selected: Exclude<Action, null> }>) => {
      if (selected === 'archive') return archiveAdminSafetyRule(request, current);
      if (selected === 'version') return createAdminSafetyRuleVersion(request, current, newVersion);
      if (preview?.previewHash === null || preview?.previewHash === undefined)
        throw new Error('Cần xem trước trước khi phát hành.');
      return publishAdminSafetyRule(request, current, preview.previewHash);
    },
    onSuccess: async (result, variables) => {
      setAction(null);
      if (variables.selected === 'version') {
        await queryClient.invalidateQueries({ queryKey: adminKeys.safetyRules() });
        window.location.assign(`/admin/safety-rules/${result.id}`);
      } else {
        await refresh(result);
        focusMainHeadingAfterDialogClose();
      }
    },
  });
  if (state.status !== 'authenticated') return null;
  if (ruleSet.isLoading) return <DetailSkeleton label="Đang tải bộ quy tắc an toàn" />;
  if (ruleSet.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={ruleSet.error}
        onRetry={() => void ruleSet.refetch()}
        resourceName="bộ quy tắc an toàn"
      />
    );
  if (!ruleSet.data) return null;
  const value = ruleSet.data;
  const draft = value.status === 'DRAFT';
  const eligibility = getSafetyRulePublishEligibility({
    canonicalHash: value.canonicalHash,
    dirty: draftState?.dirty ?? false,
    draft: draftState?.input ?? draftInput(value),
    preview,
    previewPending: previewMutation.isPending,
    publishPending: lifecycle.isPending,
    status: value.status,
  });
  const runRequirementAction = (target: SafetyRulePublishTarget) => {
    if (target === 'save') {
      const form = document.getElementById(safetyRuleFormId);
      if (form instanceof HTMLFormElement) form.requestSubmit();
      return;
    }
    if (target === 'preview') {
      previewMutation.mutate(value);
      return;
    }
    const targetIds: Readonly<
      Record<Exclude<SafetyRulePublishTarget, 'preview' | 'save'>, string>
    > = {
      'effective-period': safetyRuleFieldId('effectiveFrom'),
      metadata: safetyRuleFieldId('displayName'),
      policy: 'safety-rule-policy-section',
      rules: 'safety-rule-add-rule',
    };
    const element = document.getElementById(targetIds[target]);
    if (typeof element?.scrollIntoView === 'function') element.scrollIntoView({ block: 'center' });
    element?.focus();
  };

  return (
    <section>
      <Link className={buttonClass} href="/admin/safety-rules">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Quy tắc an toàn
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Tên hiển thị</p>
          <h1 className="text-2xl font-semibold">{value.displayName}</h1>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <div className="flex gap-1">
              <dt>Mã bộ:</dt>
              <dd>{value.key}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Phiên bản:</dt>
              <dd>{value.version}</dd>
            </div>
          </dl>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge status={value.status} />
            <EffectiveWindowBadge
              effectiveFrom={value.effectiveFrom}
              effectiveUntil={value.effectiveUntil}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminHelpDialog
            description="Tìm hiểu vòng đời bản nháp, điều kiện phát hành và ảnh hưởng của từng hành động."
            title="Hướng dẫn quản lý quy tắc an toàn"
          >
            <SafetyRuleHelpContent />
          </AdminHelpDialog>
          {draft ? (
            <button
              className={buttonClass}
              disabled={previewMutation.isPending || (draftState?.dirty ?? false)}
              onClick={() => previewMutation.mutate(value)}
              type="button"
            >
              <Eye aria-hidden="true" className="size-4" />
              {previewMutation.isPending ? 'Đang kiểm tra...' : 'Xem trước và kiểm tra'}
            </button>
          ) : null}
          {draft ? (
            <button
              aria-describedby={publishRequirementsId}
              className={primaryButtonClass}
              disabled={!eligibility.canPublish}
              onClick={() => setAction('publish')}
              type="button"
            >
              <Send aria-hidden="true" className="size-4" />
              Phát hành
            </button>
          ) : null}
          {!draft ? (
            <button
              className={buttonClass}
              onClick={() => {
                setNewVersion('');
                setAction('version');
              }}
              type="button"
            >
              <CopyPlus aria-hidden="true" className="size-4" />
              Tạo phiên bản
            </button>
          ) : null}
          {value.status !== 'ARCHIVED' ? (
            <button
              className={cautionButtonClass}
              onClick={() => setAction('archive')}
              type="button"
            >
              <Archive aria-hidden="true" className="size-4" />
              Lưu trữ
            </button>
          ) : null}
        </div>
      </div>
      {draft ? (
        <PublishRequirements eligibility={eligibility} onAction={runRequirementAction} />
      ) : null}
      <dl className="mt-6 grid gap-4 border-y py-4 text-sm md:grid-cols-3">
        <Info
          label="Khoảng hiệu lực"
          value={`${formatDate(value.effectiveFrom)} đến ${formatDate(value.effectiveUntil)}`}
        />
        <Info
          label="Quy tắc"
          value={`${value.counts.ruleCount} tổng cộng, ${value.counts.blockerCount} vấn đề chặn, ${value.counts.penaltyCount} mức phạt`}
        />
        <Info label="Phiên bản nguồn" value={value.sourceVersion ?? 'Bản nháp trống'} />
        <Info
          label="Công thức / mức tin cậy"
          value={`${value.scoreFormulaVersion} / ${value.confidencePolicyVersion}`}
        />
        <Info label="Chính sách trạng thái" value={value.statusPolicyVersion} />
      </dl>
      <TechnicalDetails
        canonicalHash={value.canonicalHash}
        previewHash={preview?.previewHash ?? null}
      />
      {previewMutation.isError ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {getAdminErrorMessage(previewMutation.error)}
        </p>
      ) : null}
      {preview ? <PreviewPanel preview={preview} /> : null}
      <div className="mt-8">
        <h2 className="text-lg font-semibold">
          {draft ? 'Trình chỉnh sửa bản nháp' : 'Định nghĩa quy tắc đã phát hành'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {draft
            ? 'Lưu thay đổi sẽ làm bản xem trước hiện tại mất hiệu lực. Hãy xem trước lại trước khi phát hành.'
            : 'Phiên bản đã phát hành hoặc lưu trữ không thể chỉnh sửa. Hãy tạo bản nháp mới để thay đổi.'}
        </p>
        <div className="mt-5">
          {draft ? (
            <AdminSafetyRuleForm
              findingCatalog={findingCatalog.data?.items}
              findingCatalogError={findingCatalog.isError}
              findingCatalogLoading={findingCatalog.isLoading}
              formId={safetyRuleFormId}
              initial={value}
              key={value.revision}
              onStateChange={setDraftState}
              pending={update.isPending}
              retryFindingCatalog={() => void findingCatalog.refetch()}
              serverError={update.isError ? update.error : undefined}
              submit={(input) => update.mutate({ current: value, input })}
              successMessage={update.isSuccess ? 'Đã lưu bản nháp.' : undefined}
            />
          ) : (
            <ReadOnlyRules value={value} />
          )}
        </div>
      </div>
      {action ? (
        <ConfirmationDialog
          actionDisabled={action === 'version' && newVersionError !== undefined}
          actionLabel={
            action === 'version'
              ? 'Tạo phiên bản nháp'
              : action === 'publish'
                ? 'Xuất bản quy tắc'
                : 'Lưu trữ quy tắc'
          }
          description={
            action === 'publish'
              ? 'Phiên bản này chỉ áp dụng cho phân tích mới. Các phân tích và báo cáo hiện có vẫn giữ bộ quy tắc đã dùng.'
              : action === 'archive'
                ? 'Lưu trữ không phải xóa. Phân tích mới sẽ không chọn phiên bản này, còn báo cáo lịch sử và lần thử lại vẫn giữ phiên bản.'
                : 'Tạo một bản nháp mới mà không thay đổi các phân tích và báo cáo hiện có.'
          }
          intent={action === 'archive' ? 'caution' : 'default'}
          onConfirm={() => lifecycle.mutate({ current: value, selected: action })}
          onOpenChange={(open) => !open && setAction(null)}
          open
          pending={lifecycle.isPending}
          pendingLabel={
            action === 'version'
              ? 'Đang tạo phiên bản...'
              : action === 'publish'
                ? 'Đang xuất bản...'
                : 'Đang lưu trữ...'
          }
          title={
            action === 'publish'
              ? `Xuất bản ${value.version}?`
              : action === 'archive'
                ? `Lưu trữ ${value.version}?`
                : 'Tạo phiên bản quy tắc an toàn'
          }
        >
          {action === 'publish' ? (
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Info label="Phiên bản" value={value.version} />
              <Info
                label="Khoảng hiệu lực"
                value={`${formatDate(value.effectiveFrom)} đến ${formatDate(value.effectiveUntil)}`}
              />
              <Info
                label="Quy tắc"
                value={`${value.counts.ruleCount} tổng cộng, ${value.counts.blockerCount} vấn đề chặn, ${value.counts.penaltyCount} mức phạt`}
              />
              <Info
                label="Phạm vi thay đổi"
                value={`${preview?.diff.items.length ?? 0} mục đã được xem trước`}
              />
            </dl>
          ) : action === 'version' ? (
            <FormField
              id="safety-rule-new-version"
              label="Phiên bản mới"
              error={
                newVersionError ??
                (lifecycle.isError
                  ? (getAdminFieldError(lifecycle.error, 'safety-rule-version')?.message ??
                    undefined)
                  : undefined)
              }
            >
              <input
                className={`${inputClass} mt-1`}
                maxLength={80}
                onChange={(event) => {
                  setNewVersion(event.target.value);
                  lifecycle.reset();
                }}
                value={newVersion}
              />
            </FormField>
          ) : null}
          {lifecycle.isError &&
          getAdminFieldError(lifecycle.error, 'safety-rule-version') === null ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(lifecycle.error)}
            </p>
          ) : null}
        </ConfirmationDialog>
      ) : null}
    </section>
  );
}

function PreviewPanel({ preview }: Readonly<{ preview: SafetyRulePreview }>) {
  return (
    <section aria-live="polite" className="mt-6 border-y py-5">
      <h2 className="text-lg font-semibold">Xem trước và kiểm tra</h2>
      <p className="mt-1 text-sm">
        Cơ sở: {preview.baseVersion ?? 'trống'} /{' '}
        {preview.validation.publishable ? 'Có thể phát hành' : 'Cần sửa lỗi trước khi phát hành'}
      </p>
      {preview.validation.errors.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm text-destructive">
          {preview.validation.errors.map((issue) => (
            <li key={`${issue.path}-${issue.code}`}>
              {getSafetyRulePathLabel(issue.path)}: {getValidationIssueMessage(issue.code)}
            </li>
          ))}
        </ul>
      ) : null}
      {preview.validation.warnings.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm">
          {preview.validation.warnings.map((issue) => (
            <li key={`${issue.path}-${issue.code}`} className="text-warning">
              {getSafetyRulePathLabel(issue.path)}: {getValidationIssueMessage(issue.code)}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[42rem] text-left text-sm">
          <thead>
            <tr className="border-y">
              <th className="p-2">Đường dẫn</th>
              <th className="p-2">Thay đổi</th>
              <th className="p-2">Ảnh hưởng</th>
              <th className="p-2">Lưu ý</th>
            </tr>
          </thead>
          <tbody>
            {preview.diff.items.map((item) => (
              <tr className="border-b" key={`${item.path}-${item.changeType}`}>
                <td className="p-2 font-mono text-xs">{item.path}</td>
                <td className="p-2">{getStatusLabel(item.changeType)}</td>
                <td className="p-2">{getStatusLabel(item.impact)}</td>
                <td className="p-2">
                  {item.warning === null
                    ? 'Không có cảnh báo tương thích.'
                    : 'Thay đổi này có thể ảnh hưởng kết quả phân tích mới.'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PublishRequirements({
  eligibility,
  onAction,
}: Readonly<{
  eligibility: SafetyRulePublishEligibility;
  onAction(target: SafetyRulePublishTarget): void;
}>) {
  return (
    <section aria-live="polite" className="mt-6 border-y py-5" id={publishRequirementsId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Điều kiện phát hành</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {eligibility.canPublish
              ? 'Bản nháp đã sẵn sàng để phát hành.'
              : eligibility.primaryNextAction
                ? `Bước tiếp theo: ${eligibility.primaryNextAction.label}.`
                : 'Hoàn tất các điều kiện chưa đạt trước khi phát hành.'}
          </p>
        </div>
      </div>
      <ul className="mt-4 space-y-3">
        {eligibility.requirements.map((requirement) => {
          const Icon =
            requirement.status === 'met'
              ? CheckCircle2
              : requirement.status === 'pending'
                ? Clock3
                : Circle;
          const statusLabel =
            requirement.status === 'met'
              ? 'Đạt'
              : requirement.status === 'pending'
                ? 'Đang chờ'
                : 'Cần hoàn tất';
          const primary =
            requirement.action?.target === eligibility.primaryNextAction?.target &&
            requirement.status === 'unmet';
          return (
            <li
              className="flex flex-col gap-2 border-l-2 pl-3 sm:flex-row sm:items-start"
              key={requirement.id}
            >
              <div className="flex min-w-0 flex-1 gap-3">
                <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                <div>
                  <p className="text-sm font-medium">
                    <span className="sr-only">{statusLabel}: </span>
                    {requirement.label}
                  </p>
                  {requirement.description ? (
                    <p className="mt-1 text-sm text-muted-foreground">{requirement.description}</p>
                  ) : null}
                </div>
              </div>
              {requirement.action && requirement.status === 'unmet' ? (
                <button
                  className={primary ? primaryButtonClass : buttonClass}
                  form={requirement.action.target === 'save' ? safetyRuleFormId : undefined}
                  onClick={() =>
                    requirement.action ? onAction(requirement.action.target) : undefined
                  }
                  type="button"
                >
                  {requirement.action.label}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TechnicalDetails({
  canonicalHash,
  previewHash,
}: Readonly<{ canonicalHash: string; previewHash: string | null }>) {
  const [copied, setCopied] = useState(false);
  const copyHash = async () => {
    if (navigator.clipboard === undefined) return;
    await navigator.clipboard.writeText(canonicalHash);
    setCopied(true);
  };
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer font-medium">Chi tiết kỹ thuật</summary>
      <div className="mt-3 space-y-3 border-l-2 pl-4">
        <div>
          <p className="text-xs font-medium uppercase text-muted-foreground">Hash bản nháp</p>
          <code className="mt-1 block break-all text-xs">{canonicalHash}</code>
          <button className={`${buttonClass} mt-2`} onClick={() => void copyHash()} type="button">
            {copied ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
            {copied ? 'Đã sao chép' : 'Sao chép hash'}
          </button>
        </div>
        <p>
          Trạng thái bản xem trước:{' '}
          <strong>
            {previewHash === null
              ? 'Chưa có'
              : previewHash === canonicalHash
                ? 'Đã cập nhật'
                : 'Không còn khớp với bản nháp'}
          </strong>
        </p>
      </div>
    </details>
  );
}

function ReadOnlyRules({ value }: Readonly<{ value: AdminSafetyRuleSet }>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[58rem] text-left text-sm">
        <thead>
          <tr className="border-y">
            <th className="p-3">Thứ tự</th>
            <th className="p-3">Mã</th>
            <th className="p-3">Danh mục</th>
            <th className="p-3">Loại</th>
            <th className="p-3">Mức độ</th>
            <th className="p-3">Bộ đánh giá</th>
            <th className="p-3">Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {(value.rules ?? []).map((rule) => (
            <tr className="border-b" key={rule.code}>
              <td className="p-3">{rule.evaluationOrder}</td>
              <td className="p-3 font-medium">{rule.code}</td>
              <td className="p-3">{getSafetyRuleCategoryLabel(rule.category)}</td>
              <td className="p-3">{getSafetyRuleTypeLabel(rule.type)}</td>
              <td className="p-3">
                <SemanticStatusBadge presentation={getSeverityPresentation(rule.severity)} />
              </td>
              <td className="p-3">{getSafetyRuleEvaluatorLabel(rule.condition.evaluator)}</td>
              <td className="p-3">{rule.enabled ? 'Đã bật' : 'Đã tắt'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        <Info label="Điểm cơ sở" value={String(value.policyConfig.baseScore)} />
        <Info label="Ngưỡng điểm sẵn sàng" value={String(value.policyConfig.minimumScore)} />
        <Info label="Ngưỡng mức tin cậy" value={String(value.policyConfig.minimumConfidence)} />
      </dl>
    </div>
  );
}

function Info({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words">{value}</dd>
    </div>
  );
}
