'use client';

import { ArrowLeft, Archive, CopyPlus, Eye, Send } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  archiveAdminSafetyRule,
  createAdminSafetyRuleVersion,
  getAdminErrorMessage,
  getAdminSafetyRule,
  previewAdminSafetyRule,
  publishAdminSafetyRule,
  updateAdminSafetyRule,
  type AdminSafetyRuleSet,
  type SafetyRuleDraftInput,
  type SafetyRulePreview,
} from '@web/features/admin/api/admin-api';
import { AdminSafetyRuleForm } from '@web/features/admin/components/admin-safety-rule-form';
import {
  buttonClass,
  destructiveButtonClass,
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
import { getValidationIssueMessage } from '@web/content/vi/domain-messages';
import { getStatusLabel } from '@web/content/vi/common';
import {
  getSafetyRuleCategoryLabel,
  getSafetyRuleEvaluatorLabel,
  getSafetyRuleTypeLabel,
} from '@web/features/admin/presentation/admin-code-presentations';
import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';

type Action = 'archive' | 'publish' | 'version' | null;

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
  const [preview, setPreview] = useState<SafetyRulePreview | null>(null);
  const ruleSet = useQuery({
    queryFn: () => getAdminSafetyRule(request, ruleSetId),
    queryKey: adminKeys.safetyRule(ruleSetId),
  });
  const refresh = async (value: AdminSafetyRuleSet) => {
    setPreview(null);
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

  return (
    <section>
      <Link className={buttonClass} href="/admin/safety-rules">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Quy tắc an toàn
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {value.key} / {value.version}
          </p>
          <h1 className="text-2xl font-semibold">{value.displayName}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge status={value.status} />
            <EffectiveWindowBadge
              effectiveFrom={value.effectiveFrom}
              effectiveUntil={value.effectiveUntil}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <button
              className={buttonClass}
              disabled={previewMutation.isPending}
              onClick={() => previewMutation.mutate(value)}
              type="button"
            >
              <Eye aria-hidden="true" className="size-4" />
              {previewMutation.isPending ? 'Đang xem trước...' : 'Xem thay đổi'}
            </button>
          ) : null}
          {draft ? (
            <button
              className={primaryButtonClass}
              disabled={
                !preview?.validation.publishable || preview.previewHash !== value.canonicalHash
              }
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
              className={destructiveButtonClass}
              onClick={() => setAction('archive')}
              type="button"
            >
              <Archive aria-hidden="true" className="size-4" />
              Lưu trữ
            </button>
          ) : null}
        </div>
      </div>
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
        <Info label="Hash chuẩn" value={value.canonicalHash} />
      </dl>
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
              initial={value}
              pending={update.isPending}
              submit={(input) => update.mutate({ current: value, input })}
            />
          ) : (
            <ReadOnlyRules value={value} />
          )}
        </div>
        {update.isError ? (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {getAdminErrorMessage(update.error)}
          </p>
        ) : null}
      </div>
      {action ? (
        <ConfirmationDialog
          actionDisabled={action === 'version' && !newVersion.trim()}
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
          intent={action === 'archive' ? 'destructive' : 'default'}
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
            <p className="text-sm">
              Hash chuẩn:{' '}
              <span className="break-all font-mono text-xs">{preview?.previewHash}</span>
            </p>
          ) : action === 'version' ? (
            <label className="text-sm font-medium">
              Phiên bản mới
              <input
                className={`${inputClass} mt-1`}
                onChange={(event) => setNewVersion(event.target.value)}
                value={newVersion}
              />
            </label>
          ) : null}
          {lifecycle.isError ? (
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
      <h2 className="text-lg font-semibold">Xem thay đổi</h2>
      <p className="mt-1 text-sm">
        Cơ sở: {preview.baseVersion ?? 'trống'} /{' '}
        {preview.validation.publishable ? 'Có thể phát hành' : 'Cần sửa lỗi trước khi phát hành'}
      </p>
      {preview.validation.errors.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm text-destructive">
          {preview.validation.errors.map((issue) => (
            <li key={`${issue.path}-${issue.code}`}>
              {issue.path}: {getValidationIssueMessage(issue.code)}
            </li>
          ))}
        </ul>
      ) : null}
      {preview.validation.warnings.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm">
          {preview.validation.warnings.map((issue) => (
            <li key={`${issue.path}-${issue.code}`}>
              Cảnh báo: {getValidationIssueMessage(issue.code)}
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
                <td className="p-2">{item.warning ?? 'Không có cảnh báo tương thích.'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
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
