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
  AdminDialog,
  buttonClass,
  destructiveButtonClass,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';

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
        throw new Error('Preview is required before publishing.');
      return publishAdminSafetyRule(request, current, preview.previewHash);
    },
    onSuccess: async (result, variables) => {
      setAction(null);
      if (variables.selected === 'version') {
        await queryClient.invalidateQueries({ queryKey: adminKeys.safetyRules() });
        window.location.assign(`/admin/safety-rules/${result.id}`);
      } else await refresh(result);
    },
  });
  if (state.status !== 'authenticated') return null;
  if (ruleSet.isLoading) return <DetailSkeleton label="Loading safety rule set" />;
  if (ruleSet.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={ruleSet.error}
        onRetry={() => void ruleSet.refetch()}
        resourceName="safety rule set"
      />
    );
  if (!ruleSet.data) return null;
  const value = ruleSet.data;
  const draft = value.status === 'DRAFT';

  return (
    <section>
      <Link className={buttonClass} href="/admin/safety-rules">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Safety rules
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {value.key} / {value.version}
          </p>
          <h1 className="text-2xl font-semibold">{value.displayName}</h1>
          <div className="mt-2">
            <StatusBadge status={value.status} />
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
              {previewMutation.isPending ? 'Previewing...' : 'Preview diff'}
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
              Publish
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
              Create version
            </button>
          ) : null}
          {value.status !== 'ARCHIVED' ? (
            <button
              className={destructiveButtonClass}
              onClick={() => setAction('archive')}
              type="button"
            >
              <Archive aria-hidden="true" className="size-4" />
              Archive
            </button>
          ) : null}
        </div>
      </div>
      <dl className="mt-6 grid gap-4 border-y py-4 text-sm md:grid-cols-3">
        <Info
          label="Effective window"
          value={`${formatDate(value.effectiveFrom)} to ${formatDate(value.effectiveUntil)}`}
        />
        <Info
          label="Rules"
          value={`${value.counts.ruleCount} total, ${value.counts.blockerCount} blockers, ${value.counts.penaltyCount} penalties`}
        />
        <Info label="Source version" value={value.sourceVersion ?? 'Blank draft'} />
        <Info
          label="Formula / confidence"
          value={`${value.scoreFormulaVersion} / ${value.confidencePolicyVersion}`}
        />
        <Info label="Status policy" value={value.statusPolicyVersion} />
        <Info label="Canonical hash" value={value.canonicalHash} />
      </dl>
      {previewMutation.isError ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {getAdminErrorMessage(previewMutation.error)}
        </p>
      ) : null}
      {preview ? <PreviewPanel preview={preview} /> : null}
      <div className="mt-8">
        <h2 className="text-lg font-semibold">
          {draft ? 'Draft editor' : 'Published rule definition'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {draft
            ? 'Saving changes invalidates the current preview. Preview again before publishing.'
            : 'Published and archived versions are immutable. Create a new draft version to make changes.'}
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
        <AdminDialog
          close={() => {
            if (!lifecycle.isPending) setAction(null);
          }}
          title={
            action === 'publish'
              ? `Publish ${value.version}?`
              : action === 'archive'
                ? `Archive ${value.version}?`
                : 'Create safety rule version'
          }
        >
          {action === 'publish' ? (
            <>
              <p className="text-sm">
                Canonical hash:{' '}
                <span className="break-all font-mono text-xs">{preview?.previewHash}</span>
              </p>
              <p className="mt-3 text-sm text-muted-foreground">
                This immutable version applies only to new analyses in its effective window.
                Existing analyses, retries and reports keep their original rule snapshot.
              </p>
            </>
          ) : action === 'archive' ? (
            <p className="text-sm text-muted-foreground">
              Archiving is not deletion. New analyses will not select this version, while historical
              reports and retries retain it.
            </p>
          ) : (
            <label className="text-sm font-medium">
              New version
              <input
                className={`${inputClass} mt-1`}
                onChange={(event) => setNewVersion(event.target.value)}
                value={newVersion}
              />
            </label>
          )}
          {lifecycle.isError ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(lifecycle.error)}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <button
              className={buttonClass}
              disabled={lifecycle.isPending}
              onClick={() => setAction(null)}
              type="button"
            >
              Cancel
            </button>
            <button
              className={action === 'archive' ? destructiveButtonClass : primaryButtonClass}
              disabled={lifecycle.isPending || (action === 'version' && !newVersion.trim())}
              onClick={() => lifecycle.mutate({ current: value, selected: action })}
              type="button"
            >
              {lifecycle.isPending
                ? 'Saving...'
                : action === 'version'
                  ? 'Create draft version'
                  : `Confirm ${action}`}
            </button>
          </div>
        </AdminDialog>
      ) : null}
    </section>
  );
}

function PreviewPanel({ preview }: Readonly<{ preview: SafetyRulePreview }>) {
  return (
    <section aria-live="polite" className="mt-6 border-y py-5">
      <h2 className="text-lg font-semibold">Preview diff</h2>
      <p className="mt-1 text-sm">
        Base: {preview.baseVersion ?? 'blank'} /{' '}
        {preview.validation.publishable ? 'Publishable' : 'Blocked by validation'}
      </p>
      {preview.validation.errors.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm text-destructive">
          {preview.validation.errors.map((issue) => (
            <li key={`${issue.path}-${issue.code}`}>
              {issue.path}: {issue.message}
            </li>
          ))}
        </ul>
      ) : null}
      {preview.validation.warnings.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm">
          {preview.validation.warnings.map((issue) => (
            <li key={`${issue.path}-${issue.code}`}>Warning: {issue.message}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[42rem] text-left text-sm">
          <thead>
            <tr className="border-y">
              <th className="p-2">Path</th>
              <th className="p-2">Change</th>
              <th className="p-2">Impact</th>
              <th className="p-2">Notice</th>
            </tr>
          </thead>
          <tbody>
            {preview.diff.items.map((item) => (
              <tr className="border-b" key={`${item.path}-${item.changeType}`}>
                <td className="p-2 font-mono text-xs">{item.path}</td>
                <td className="p-2">{item.changeType}</td>
                <td className="p-2">{item.impact}</td>
                <td className="p-2">{item.warning ?? 'No compatibility warning.'}</td>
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
            <th className="p-3">Order</th>
            <th className="p-3">Code</th>
            <th className="p-3">Category</th>
            <th className="p-3">Type</th>
            <th className="p-3">Evaluator</th>
            <th className="p-3">State</th>
          </tr>
        </thead>
        <tbody>
          {(value.rules ?? []).map((rule) => (
            <tr className="border-b" key={rule.code}>
              <td className="p-3">{rule.evaluationOrder}</td>
              <td className="p-3 font-medium">{rule.code}</td>
              <td className="p-3">{rule.category}</td>
              <td className="p-3">{rule.type}</td>
              <td className="p-3">{rule.condition.evaluator}</td>
              <td className="p-3">{rule.enabled ? 'Enabled' : 'Disabled'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        <Info label="Base score" value={String(value.policyConfig.baseScore)} />
        <Info label="Ready score threshold" value={String(value.policyConfig.minimumScore)} />
        <Info label="Confidence threshold" value={String(value.policyConfig.minimumConfidence)} />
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
