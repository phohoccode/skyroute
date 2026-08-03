'use client';

import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2 } from 'lucide-react';
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type {
  AdminSafetyFindingCatalogItem,
  AdminSafetyRuleSet,
  SafetyRuleCondition,
  SafetyRuleDraftInput,
  SafetyRuleInput,
} from '@web/features/admin/api/admin-api';
import { getStatusLabel } from '@web/content/vi/common';
import { getSafetyRuleCategoryLabel } from '@web/features/admin/presentation/admin-code-presentations';
import {
  getSafetyRuleIssueSummary,
  getSafetyRuleServerIssues,
  issueMatchesPath,
  safetyRuleFieldId,
  validateSafetyRuleDraft,
  type SafetyRuleFormIssue,
} from '@web/features/admin/validation/safety-rule-draft';
import { getAdminErrorMessage } from '@web/features/admin/api/admin-api';
import { cn } from '@web/lib/utils';
import {
  buttonClass,
  destructiveButtonClass,
  inputClass,
  primaryButtonClass,
} from '@web/features/admin/components/admin-ui';
import { SafetyFindingCodeSelector } from '@web/features/admin/components/safety-finding-code-selector';

const categories = [
  'RESTRICTED_ZONE',
  'WEATHER',
  'TERRAIN',
  'BATTERY',
  'DATA_QUALITY',
  'SYSTEM',
] as const;

const policyFieldLabels = {
  baseScore: 'Điểm cơ sở',
  minimumConfidence: 'Mức tin cậy tối thiểu',
  minimumScore: 'Điểm tối thiểu',
} as const;

function localDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function availableRuleCode(base: string, rules: readonly SafetyRuleInput[]): string {
  const existing = new Set(rules.map((rule) => rule.code.trim().toUpperCase()));
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

function defaultRule(order: number, rules: readonly SafetyRuleInput[]): SafetyRuleInput {
  const code = availableRuleCode('SAFETY_WEATHER_WIND_LIMIT', rules);
  return {
    category: 'WEATHER',
    code,
    condition: {
      evaluator: 'WEATHER_SUSTAINED_WIND_LIMIT',
      schemaVersion: 'safety-rule-schema-v1',
    },
    enabled: true,
    evaluationOrder: order,
    evidenceRequired: ['measuredValue', 'thresholdValue', 'sourceVersion'],
    isBlocker: true,
    message: 'Đã vượt ngưỡng an toàn.',
    reasonCode: code,
    recommendation: 'Hãy xem lại lộ trình và điều kiện vận hành.',
    severity: 'CRITICAL',
    type: 'HARD_BLOCKER',
  };
}

export function emptySafetyRuleDraft(): SafetyRuleDraftInput {
  const now = new Date();
  now.setMilliseconds(0);
  return {
    confidencePolicyVersion: 'safety-confidence-mvp-v1',
    description: 'Bản nháp chính sách an toàn do quản trị viên quản lý.',
    displayName: 'Quy tắc an toàn',
    effectiveFrom: now.toISOString(),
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
    rules: [],
    schemaVersion: 'safety-rule-schema-v1',
    scoreFormulaVersion: 'safety-score-mvp-v1',
    statusPolicyVersion: 'safety-status-policy-mvp-v1',
    version: '',
  };
}

function asInput(model: AdminSafetyRuleSet): SafetyRuleDraftInput {
  return {
    confidencePolicyVersion: model.confidencePolicyVersion,
    description: model.description,
    displayName: model.displayName,
    effectiveFrom: model.effectiveFrom,
    effectiveUntil: model.effectiveUntil,
    policyConfig: model.policyConfig,
    rules: model.rules ?? [],
    schemaVersion: model.schemaVersion,
    scoreFormulaVersion: model.scoreFormulaVersion,
    statusPolicyVersion: model.statusPolicyVersion,
    version: model.version,
  };
}

function numberInputValue(value: number): string | number {
  return Number.isFinite(value) ? value : '';
}

function parseNumberInput(value: string): number {
  return value.trim().length === 0 ? Number.NaN : Number(value);
}

function focusSafetyRulePath(path: string | undefined): void {
  if (path === undefined) return;
  let candidate = path;
  let element: HTMLElement | null = null;
  while (candidate.length > 0 && element === null) {
    element = document.getElementById(safetyRuleFieldId(candidate));
    const separator = candidate.lastIndexOf('.');
    candidate = separator < 0 ? '' : candidate.slice(0, separator);
  }
  if (element === null) {
    const ruleIndex = /^rules\.(\d+)/.exec(path)?.[1];
    element =
      ruleIndex === undefined ? null : document.getElementById(`safety-rule-card-${ruleIndex}`);
  }
  if (typeof element?.scrollIntoView === 'function') {
    element.scrollIntoView({ block: 'center' });
  }
  element?.focus({ preventScroll: true });
}

export type SafetyRuleDraftFormState = Readonly<{
  dirty: boolean;
  input: SafetyRuleDraftInput;
}>;

export function AdminSafetyRuleForm({
  findingCatalog = [],
  findingCatalogError = false,
  findingCatalogLoading = false,
  formId,
  initial,
  onStateChange,
  pending,
  retryFindingCatalog,
  serverError,
  submit,
  successMessage,
}: Readonly<{
  findingCatalog?: readonly AdminSafetyFindingCatalogItem[];
  findingCatalogError?: boolean;
  findingCatalogLoading?: boolean;
  formId?: string;
  initial?: AdminSafetyRuleSet;
  onStateChange?(state: SafetyRuleDraftFormState): void;
  pending: boolean;
  retryFindingCatalog?(): void;
  serverError?: unknown;
  submit(input: SafetyRuleDraftInput): void;
  successMessage?: string;
}>) {
  const ruleKeyPrefix = useId().replaceAll(':', '');
  const [value, setValue] = useState<SafetyRuleDraftInput>(() =>
    initial ? asInput(initial) : emptySafetyRuleDraft(),
  );
  const nextRuleKey = useRef(value.rules.length);
  const submitLocked = useRef(false);
  const [ruleKeys, setRuleKeys] = useState(() =>
    value.rules.map((_, index) => `${ruleKeyPrefix}-rule-${index}`),
  );
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [dismissedServer, setDismissedServer] = useState<
    Readonly<{ error: unknown; formError: boolean; issueIds: readonly string[] }>
  >({ error: undefined, formError: false, issueIds: [] });
  const initialValue = useMemo(() => (initial ? asInput(initial) : null), [initial]);
  const legacyRuleCodes = useMemo(
    () => new Set(initial?.rules?.map((rule) => rule.code) ?? []),
    [initial],
  );
  const legacyReasonCodes = useMemo(
    () => new Set(initial?.rules?.map((rule) => rule.reasonCode) ?? []),
    [initial],
  );
  const mappedServer = useMemo(() => getSafetyRuleServerIssues(serverError), [serverError]);
  const dismissedIssueIds = useMemo(
    () =>
      dismissedServer.error === serverError ? new Set(dismissedServer.issueIds) : new Set<string>(),
    [dismissedServer, serverError],
  );
  const serverIssues = useMemo(
    () => mappedServer.issues.filter((issue) => !dismissedIssueIds.has(issue.id)),
    [dismissedIssueIds, mappedServer.issues],
  );
  const validationActive = hasSubmitted || mappedServer.issues.length > 0 || mappedServer.unmapped;
  const clientIssues = useMemo(
    () =>
      validationActive
        ? validateSafetyRuleDraft(value, { legacyReasonCodes, legacyRuleCodes })
        : [],
    [legacyReasonCodes, legacyRuleCodes, validationActive, value],
  );
  const issues = useMemo(() => {
    const serverByPath = new Map(
      serverIssues.flatMap((issue) =>
        issue.path === undefined ? [] : [[issue.path, issue] as const],
      ),
    );
    const merged = clientIssues.map(
      (issue) => (issue.path === undefined ? undefined : serverByPath.get(issue.path)) ?? issue,
    );
    const clientPaths = new Set(clientIssues.flatMap((issue) => (issue.path ? [issue.path] : [])));
    return [...merged, ...serverIssues.filter((issue) => !clientPaths.has(issue.path ?? ''))];
  }, [clientIssues, serverIssues]);
  const formError =
    serverError !== undefined &&
    !(dismissedServer.error === serverError && dismissedServer.formError) &&
    (mappedServer.unmapped || mappedServer.issues.length === 0)
      ? getAdminErrorMessage(serverError)
      : null;
  const dirty = initialValue !== null && JSON.stringify(value) !== JSON.stringify(initialValue);
  useEffect(() => {
    onStateChange?.({ dirty, input: value });
  }, [dirty, onStateChange, value]);
  useEffect(() => {
    if (!pending) submitLocked.current = false;
  }, [pending]);
  useEffect(() => {
    focusSafetyRulePath(mappedServer.issues[0]?.path);
  }, [mappedServer.issues]);

  const commit = (
    next: SafetyRuleDraftInput,
    changedPath: string,
    clearAllServerIssues = false,
  ) => {
    setValue(next);
    if (serverError !== undefined) {
      const issueIds = mappedServer.issues
        .filter(
          (issue) =>
            clearAllServerIssues ||
            issueMatchesPath(issue, changedPath) ||
            (issue.path !== undefined && changedPath.startsWith(`${issue.path}.`)),
        )
        .map((issue) => issue.id);
      setDismissedServer((current) => ({
        error: serverError,
        formError: true,
        issueIds: [
          ...new Set([...(current.error === serverError ? current.issueIds : []), ...issueIds]),
        ],
      }));
    }
  };
  const updateRule = (index: number, rule: SafetyRuleInput, changedPath: string) => {
    commit(
      {
        ...value,
        rules: value.rules.map((item, itemIndex) => (itemIndex === index ? rule : item)),
      },
      `rules.${index}.${changedPath}`,
    );
  };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= value.rules.length) return;
    const rules = [...value.rules];
    [rules[index], rules[target]] = [rules[target]!, rules[index]!];
    const keys = [...ruleKeys];
    [keys[index], keys[target]] = [keys[target]!, keys[index]!];
    setRuleKeys(keys);
    commit(
      {
        ...value,
        rules: rules.map((rule, order) => ({ ...rule, evaluationOrder: order + 1 })),
      },
      'rules',
      true,
    );
  };

  return (
    <form
      id={formId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || submitLocked.current) return;
        const nextIssues = validateSafetyRuleDraft(value, { legacyReasonCodes, legacyRuleCodes });
        setHasSubmitted(true);
        if (serverError !== undefined) {
          setDismissedServer({
            error: serverError,
            formError: true,
            issueIds: mappedServer.issues.map((issue) => issue.id),
          });
        }
        if (nextIssues.length > 0) {
          focusSafetyRulePath(nextIssues[0]?.path);
          return;
        }
        submitLocked.current = true;
        try {
          submit(value);
        } catch (error) {
          submitLocked.current = false;
          throw error;
        }
      }}
    >
      <ValidationSummary issues={issues} />
      {formError ? (
        <p
          className="mb-5 border-l-2 border-destructive pl-3 text-sm text-destructive"
          role="alert"
        >
          {formError}
        </p>
      ) : null}
      {successMessage && !dirty ? (
        <p
          className="mb-5 text-sm font-medium text-emerald-700 dark:text-emerald-300"
          role="status"
        >
          {successMessage}
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2" id="safety-rule-metadata-section" tabIndex={-1}>
        <Field issues={issues} label="Phiên bản" path="version">
          <input
            className={inputClass}
            disabled={initial !== undefined}
            onChange={(event) => commit({ ...value, version: event.target.value }, 'version')}
            required
            value={value.version}
          />
        </Field>
        <Field issues={issues} label="Tên hiển thị" path="displayName">
          <input
            className={inputClass}
            onChange={(event) =>
              commit({ ...value, displayName: event.target.value }, 'displayName')
            }
            required
            value={value.displayName}
          />
        </Field>
        <Field issues={issues} label="Có hiệu lực từ" path="effectiveFrom">
          <input
            className={inputClass}
            onChange={(event) =>
              commit(
                {
                  ...value,
                  effectiveFrom: event.target.value
                    ? new Date(event.target.value).toISOString()
                    : '',
                },
                'effectiveFrom',
              )
            }
            required
            type="datetime-local"
            value={localDate(value.effectiveFrom)}
          />
        </Field>
        <Field issues={issues} label="Có hiệu lực đến" path="effectiveUntil">
          <input
            className={inputClass}
            onChange={(event) =>
              commit(
                {
                  ...value,
                  effectiveUntil: event.target.value
                    ? new Date(event.target.value).toISOString()
                    : null,
                },
                'effectiveUntil',
              )
            }
            type="datetime-local"
            value={value.effectiveUntil ? localDate(value.effectiveUntil) : ''}
          />
        </Field>
      </div>
      <Field issues={issues} label="Mô tả" path="description">
        <textarea
          className={`${inputClass} mt-4 h-24 py-2`}
          onChange={(event) => commit({ ...value, description: event.target.value }, 'description')}
          required
          value={value.description}
        />
      </Field>
      <fieldset className="mt-6 border-y py-5" id="safety-rule-policy-section" tabIndex={-1}>
        <legend className="font-semibold">Chính sách tính điểm và trạng thái</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(['baseScore', 'minimumScore', 'minimumConfidence'] as const).map((key) => (
            <Field
              issues={issues}
              key={key}
              label={policyFieldLabels[key]}
              path={`policyConfig.${key}`}
            >
              <input
                className={inputClass}
                max="100"
                min="0"
                onChange={(event) =>
                  commit(
                    {
                      ...value,
                      policyConfig: {
                        ...value.policyConfig,
                        [key]: parseNumberInput(event.target.value),
                      },
                    },
                    `policyConfig.${key}`,
                  )
                }
                type="number"
                value={numberInputValue(value.policyConfig[key])}
              />
            </Field>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <Field
              issues={issues}
              key={category}
              label={`Giới hạn ${getStatusLabel(category).toLocaleLowerCase('vi-VN')}`}
              path={`policyConfig.categoryCaps.${category}`}
            >
              <input
                className={inputClass}
                min="0"
                onChange={(event) =>
                  commit(
                    {
                      ...value,
                      policyConfig: {
                        ...value.policyConfig,
                        categoryCaps: {
                          ...value.policyConfig.categoryCaps,
                          [category]: parseNumberInput(event.target.value),
                        },
                      },
                    },
                    `policyConfig.categoryCaps.${category}`,
                  )
                }
                type="number"
                value={numberInputValue(value.policyConfig.categoryCaps[category])}
              />
            </Field>
          ))}
        </div>
      </fieldset>
      <div className="mt-6 flex items-center justify-between gap-3" id="safety-rule-rules-section">
        <div>
          <h3 className="font-semibold">Định nghĩa quy tắc</h3>
          <p className="text-sm text-muted-foreground">Quy tắc chạy theo thứ tự hiển thị.</p>
        </div>
        <button
          className={buttonClass}
          id="safety-rule-add-rule"
          onClick={() => {
            const key = `${ruleKeyPrefix}-rule-${nextRuleKey.current++}`;
            setRuleKeys([...ruleKeys, key]);
            commit(
              {
                ...value,
                rules: [...value.rules, defaultRule(value.rules.length + 1, value.rules)],
              },
              'rules',
              true,
            );
          }}
          type="button"
        >
          <Plus aria-hidden="true" className="size-4" /> Thêm quy tắc
        </button>
      </div>
      <div className="mt-4 space-y-4">
        {value.rules.map((rule, index) => (
          <RuleEditor
            findingCatalog={findingCatalog}
            findingCatalogError={findingCatalogError}
            findingCatalogLoading={findingCatalogLoading}
            index={index}
            issues={issues}
            key={ruleKeys[index]}
            move={move}
            remove={() => {
              setRuleKeys(ruleKeys.filter((_, itemIndex) => itemIndex !== index));
              commit(
                {
                  ...value,
                  rules: value.rules
                    .filter((_, itemIndex) => itemIndex !== index)
                    .map((item, order) => ({ ...item, evaluationOrder: order + 1 })),
                },
                'rules',
                true,
              );
            }}
            rule={rule}
            retryFindingCatalog={retryFindingCatalog}
            update={(next, changedPath) => updateRule(index, next, changedPath)}
          />
        ))}
      </div>
      <button className={`${primaryButtonClass} mt-6`} disabled={pending} type="submit">
        {pending ? 'Đang lưu...' : initial ? 'Lưu bản nháp' : 'Tạo bản nháp'}
      </button>
    </form>
  );
}

function RuleEditor({
  findingCatalog,
  findingCatalogError,
  findingCatalogLoading,
  index,
  issues,
  move,
  remove,
  retryFindingCatalog,
  rule,
  update,
}: Readonly<{
  findingCatalog: readonly AdminSafetyFindingCatalogItem[];
  findingCatalogError: boolean;
  findingCatalogLoading: boolean;
  index: number;
  issues: readonly SafetyRuleFormIssue[];
  move(index: number, direction: -1 | 1): void;
  remove(): void;
  retryFindingCatalog?(): void;
  rule: SafetyRuleInput;
  update(rule: SafetyRuleInput, changedPath: string): void;
}>) {
  const penalty =
    rule.condition.evaluator === 'FINDING_CODE' ||
    rule.condition.evaluator === 'BATTERY_CONFIDENCE';
  const penaltyCondition = penalty
    ? (rule.condition as Extract<SafetyRuleCondition, { aggregation: string }>)
    : null;
  const ruleIssues = issues.filter((issue) => issue.path?.startsWith(`rules.${index}`));
  return (
    <fieldset
      className={cn('rounded-md border p-4', ruleIssues.length > 0 && 'border-destructive/60')}
      id={`safety-rule-card-${index}`}
      tabIndex={-1}
    >
      <legend className="px-2 text-sm font-semibold">
        Quy tắc {index + 1}
        {ruleIssues.length > 0 ? (
          <span className="ml-2 text-destructive">{ruleIssues.length} lỗi cần sửa</span>
        ) : null}
      </legend>
      <div className="mb-4 flex justify-end gap-2">
        <button
          aria-label={`Di chuyển quy tắc ${index + 1} lên`}
          className={buttonClass}
          onClick={() => move(index, -1)}
          type="button"
        >
          <ArrowUp aria-hidden="true" className="size-4" />
        </button>
        <button
          aria-label={`Di chuyển quy tắc ${index + 1} xuống`}
          className={buttonClass}
          onClick={() => move(index, 1)}
          type="button"
        >
          <ArrowDown aria-hidden="true" className="size-4" />
        </button>
        <button
          aria-label={`Xóa quy tắc ${index + 1}`}
          className={destructiveButtonClass}
          onClick={remove}
          type="button"
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field issues={issues} label="Danh mục" path={`rules.${index}.category`}>
          <select
            className={inputClass}
            onChange={(event) =>
              update(
                { ...rule, category: event.target.value as SafetyRuleInput['category'] },
                'category',
              )
            }
            value={rule.category}
          >
            {categories.map((category) => (
              <option key={category} value={category}>
                {getSafetyRuleCategoryLabel(category)}
              </option>
            ))}
          </select>
        </Field>
        <Field issues={issues} label="Loại quy tắc" path={`rules.${index}.type`}>
          <select
            className={inputClass}
            onChange={(event) => {
              const type = event.target.value as SafetyRuleInput['type'];
              const isPenalty = type === 'SCORE_PENALTY';
              update(
                {
                  ...rule,
                  type,
                  isBlocker: type === 'HARD_BLOCKER',
                  condition: isPenalty
                    ? {
                        aggregation: 'SUM_CAPPED',
                        basePenalty: 5,
                        evaluator: 'FINDING_CODE',
                        findingCodes: [],
                        maximumPenalty: 15,
                        scaling: { mode: 'FIXED' },
                        schemaVersion: 'safety-rule-schema-v1',
                      }
                    : {
                        evaluator: 'WEATHER_SUSTAINED_WIND_LIMIT',
                        schemaVersion: 'safety-rule-schema-v1',
                      },
                },
                'type',
              );
            }}
            value={rule.type}
          >
            <option value="HARD_BLOCKER">Vấn đề chặn bắt buộc</option>
            <option value="SCORE_PENALTY">Trừ điểm</option>
          </select>
        </Field>
        <Field issues={issues} label="Bộ đánh giá" path={`rules.${index}.condition.evaluator`}>
          <select
            className={inputClass}
            onChange={(event) => {
              const evaluator = event.target.value as
                'BATTERY_CONFIDENCE' | 'FINDING_CODE' | 'WEATHER_SUSTAINED_WIND_LIMIT';
              update(
                {
                  ...rule,
                  condition: penaltyCondition
                    ? evaluator === 'FINDING_CODE'
                      ? {
                          ...penaltyCondition,
                          evaluator,
                          findingCodes: penaltyCondition.findingCodes ?? [],
                        }
                      : {
                          aggregation: penaltyCondition.aggregation,
                          basePenalty: penaltyCondition.basePenalty,
                          evaluator,
                          maximumPenalty: penaltyCondition.maximumPenalty,
                          scaling: penaltyCondition.scaling,
                          schemaVersion: penaltyCondition.schemaVersion,
                        }
                    : {
                        evaluator: evaluator as 'WEATHER_SUSTAINED_WIND_LIMIT',
                        schemaVersion: rule.condition.schemaVersion,
                      },
                },
                'condition',
              );
            }}
            value={rule.condition.evaluator}
          >
            {penalty ? (
              <>
                <option value="FINDING_CODE">Mã phát hiện</option>
                <option value="BATTERY_CONFIDENCE">Mức tin cậy pin</option>
              </>
            ) : (
              <>
                <option value="RESTRICTED_ZONE_PROHIBITED_INTERSECTION">
                  Giao khu vực cấm bay
                </option>
                <option value="WEATHER_SUSTAINED_WIND_LIMIT">Giới hạn gió duy trì</option>
                <option value="WEATHER_GUST_LIMIT">Giới hạn gió giật</option>
                <option value="BATTERY_CAPACITY">Dung lượng pin</option>
                <option value="BATTERY_RETURN_RESERVE">Dự phòng pin khi quay về</option>
              </>
            )}
          </select>
        </Field>
        <Field issues={issues} label="Mức độ" path={`rules.${index}.severity`}>
          <select
            className={inputClass}
            onChange={(event) =>
              update(
                { ...rule, severity: event.target.value as SafetyRuleInput['severity'] },
                'severity',
              )
            }
            value={rule.severity}
          >
            <option value="INFO">Thông tin</option>
            <option value="WARNING">Cảnh báo</option>
            <option value="CRITICAL">Nghiêm trọng</option>
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
          <input
            checked={rule.enabled}
            onChange={(event) => update({ ...rule, enabled: event.target.checked }, 'enabled')}
            type="checkbox"
          />{' '}
          Đã bật
        </label>
      </div>
      {penaltyCondition ? (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Field
            issues={issues}
            label="Điểm trừ cơ sở"
            path={`rules.${index}.condition.basePenalty`}
          >
            <input
              className={inputClass}
              min="0"
              onChange={(event) =>
                update(
                  {
                    ...rule,
                    condition: {
                      ...penaltyCondition,
                      basePenalty: parseNumberInput(event.target.value),
                    },
                  },
                  'condition.basePenalty',
                )
              }
              type="number"
              value={numberInputValue(penaltyCondition.basePenalty)}
            />
          </Field>
          <Field
            issues={issues}
            label="Điểm trừ tối đa"
            path={`rules.${index}.condition.maximumPenalty`}
          >
            <input
              className={inputClass}
              min="0"
              onChange={(event) =>
                update(
                  {
                    ...rule,
                    condition: {
                      ...penaltyCondition,
                      maximumPenalty: parseNumberInput(event.target.value),
                    },
                  },
                  'condition.maximumPenalty',
                )
              }
              type="number"
              value={numberInputValue(penaltyCondition.maximumPenalty)}
            />
          </Field>
          {penaltyCondition.evaluator === 'FINDING_CODE' ? (
            <Field
              description="Chọn một hoặc nhiều phát hiện do hệ thống phân tích tạo ra."
              issues={issues}
              label="Mã phát hiện"
              path={`rules.${index}.condition.findingCodes`}
            >
              <SafetyFindingCodeSelector
                error={findingCatalogError}
                items={findingCatalog}
                loading={findingCatalogLoading}
                onChange={(findingCodes) =>
                  update(
                    {
                      ...rule,
                      condition: { ...penaltyCondition, findingCodes },
                    },
                    'condition.findingCodes',
                  )
                }
                retry={retryFindingCatalog}
                selected={penaltyCondition.findingCodes ?? []}
              />
            </Field>
          ) : null}
        </div>
      ) : null}
      <div className="mt-4">
        <Field issues={issues} label="Thông báo" path={`rules.${index}.message`}>
          <input
            className={inputClass}
            onChange={(event) => update({ ...rule, message: event.target.value }, 'message')}
            required
            value={rule.message}
          />
        </Field>
      </div>
      <Field issues={issues} label="Khuyến nghị" path={`rules.${index}.recommendation`}>
        <textarea
          className={`${inputClass} mt-4 h-20 py-2`}
          onChange={(event) =>
            update({ ...rule, recommendation: event.target.value }, 'recommendation')
          }
          required
          value={rule.recommendation}
        />
      </Field>
      <details
        className="mt-4 border-t pt-4"
        open={ruleIssues.some(
          (issue) => issue.path?.endsWith('.code') || issue.path?.endsWith('.reasonCode'),
        )}
      >
        <summary className="cursor-pointer text-sm font-semibold">Chi tiết kỹ thuật</summary>
        <p className="mt-2 text-sm text-muted-foreground">
          Các mã này được lưu trong báo cáo và tích hợp. Chỉ thay đổi khi đã xác nhận contract với
          hệ thống sử dụng dữ liệu.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field
            description="Dùng chữ cái, chữ số và dấu gạch dưới; mã phải duy nhất trong bản nháp."
            issues={issues}
            label="Mã quy tắc"
            path={`rules.${index}.code`}
          >
            <input
              className={`${inputClass} font-mono`}
              onChange={(event) => update({ ...rule, code: event.target.value }, 'code')}
              required
              value={rule.code}
            />
          </Field>
          <Field
            description="Mã giải thích kết quả; độc lập với mã quy tắc và được giữ ổn định khi phát hành."
            issues={issues}
            label="Mã lý do"
            path={`rules.${index}.reasonCode`}
          >
            <input
              className={`${inputClass} font-mono`}
              onChange={(event) =>
                update({ ...rule, reasonCode: event.target.value }, 'reasonCode')
              }
              required
              value={rule.reasonCode}
            />
          </Field>
        </div>
      </details>
    </fieldset>
  );
}

function ValidationSummary({ issues }: Readonly<{ issues: readonly SafetyRuleFormIssue[] }>) {
  if (issues.length === 0) return null;
  const visibleIssues = issues.slice(0, 10);
  return (
    <section
      aria-labelledby="safety-rule-validation-summary-title"
      className="mb-6 border-l-4 border-destructive bg-destructive/5 p-4"
    >
      <div className="flex gap-3">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="min-w-0">
          <h3 className="font-semibold" id="safety-rule-validation-summary-title">
            Chưa thể lưu bản nháp
          </h3>
          <p className="mt-1 text-sm">
            Có {issues.length} nội dung cần sửa. Chọn một mục để đi đến trường tương ứng.
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {visibleIssues.map((issue) => (
              <li key={issue.id}>
                <button
                  className="text-left font-medium text-destructive underline underline-offset-4"
                  onClick={() => focusSafetyRulePath(issue.path)}
                  type="button"
                >
                  {getSafetyRuleIssueSummary(issue)}
                </button>
              </li>
            ))}
          </ul>
          {issues.length > visibleIssues.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Còn {issues.length - visibleIssues.length} nội dung khác được đánh dấu trực tiếp trong
              biểu mẫu.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

type FieldControlProps = Readonly<{
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  className?: string;
  id?: string;
}>;

function Field({
  children,
  description,
  issues,
  label,
  path,
}: Readonly<{
  children: ReactNode;
  description?: string;
  issues: readonly SafetyRuleFormIssue[];
  label: string;
  path: string;
}>) {
  const fieldId = safetyRuleFieldId(path);
  const fieldIssues = issues.filter((issue) => issue.path === path);
  const descriptionId = description ? `${fieldId}-description` : undefined;
  const errorId = fieldIssues.length > 0 ? `${fieldId}-error` : undefined;
  const element = isValidElement<FieldControlProps>(children) ? children : null;
  const describedBy = [element?.props['aria-describedby'], descriptionId, errorId]
    .filter(Boolean)
    .join(' ');
  const control =
    element === null
      ? children
      : cloneElement(element, {
          'aria-describedby': describedBy || undefined,
          'aria-invalid': fieldIssues.length > 0 || undefined,
          className: cn(
            element.props.className,
            fieldIssues.length > 0 &&
              'border-destructive focus-visible:border-destructive focus-visible:ring-destructive',
          ),
          id: fieldId,
        });
  return (
    <div className="block text-sm font-medium">
      <label htmlFor={fieldId}>{label}</label>
      <span className="mt-1 block">{control}</span>
      {description ? (
        <p className="mt-1 text-xs font-normal text-muted-foreground" id={descriptionId}>
          {description}
        </p>
      ) : null}
      {fieldIssues.length > 0 ? (
        <p className="mt-1 text-sm font-normal text-destructive" id={errorId}>
          {fieldIssues.map((issue) => issue.message).join(' ')}
        </p>
      ) : null}
    </div>
  );
}
