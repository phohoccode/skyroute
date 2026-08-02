'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { cloneElement, isValidElement, useId, useMemo, useState, type ReactNode } from 'react';

import type {
  AdminSafetyRuleSet,
  SafetyRuleCondition,
  SafetyRuleDraftInput,
  SafetyRuleInput,
} from '@web/features/admin/api/admin-api';
import { getStatusLabel } from '@web/content/vi/common';
import { getSafetyRuleCategoryLabel } from '@web/features/admin/presentation/admin-code-presentations';
import {
  buttonClass,
  destructiveButtonClass,
  inputClass,
  primaryButtonClass,
} from '@web/features/admin/components/admin-ui';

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
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function defaultRule(order: number): SafetyRuleInput {
  return {
    category: 'WEATHER',
    code: `NEW_RULE_${order}`,
    condition: {
      evaluator: 'WEATHER_SUSTAINED_WIND_LIMIT',
      schemaVersion: 'safety-rule-schema-v1',
    },
    enabled: true,
    evaluationOrder: order,
    evidenceRequired: ['measuredValue', 'thresholdValue', 'sourceVersion'],
    isBlocker: true,
    message: 'Đã vượt ngưỡng an toàn.',
    reasonCode: `NEW_RULE_${order}`,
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

export function AdminSafetyRuleForm({
  initial,
  pending,
  submit,
}: Readonly<{
  initial?: AdminSafetyRuleSet;
  pending: boolean;
  submit(input: SafetyRuleDraftInput): void;
}>) {
  const [value, setValue] = useState<SafetyRuleDraftInput>(() =>
    initial ? asInput(initial) : emptySafetyRuleDraft(),
  );
  const duplicateCodes = useMemo(() => {
    const seen = new Set<string>();
    return value.rules
      .map((rule) => rule.code.trim())
      .filter((code) => (seen.has(code) ? true : !seen.add(code) && false));
  }, [value.rules]);
  const updateRule = (index: number, rule: SafetyRuleInput) => {
    setValue((current) => ({
      ...current,
      rules: current.rules.map((item, itemIndex) => (itemIndex === index ? rule : item)),
    }));
  };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= value.rules.length) return;
    const rules = [...value.rules];
    [rules[index], rules[target]] = [rules[target]!, rules[index]!];
    setValue({
      ...value,
      rules: rules.map((rule, order) => ({ ...rule, evaluationOrder: order + 1 })),
    });
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (duplicateCodes.length === 0) submit(value);
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Phiên bản">
          <input
            className={inputClass}
            disabled={initial !== undefined}
            onChange={(event) => setValue({ ...value, version: event.target.value })}
            required
            value={value.version}
          />
        </Field>
        <Field label="Tên hiển thị">
          <input
            className={inputClass}
            onChange={(event) => setValue({ ...value, displayName: event.target.value })}
            required
            value={value.displayName}
          />
        </Field>
        <Field label="Có hiệu lực từ">
          <input
            className={inputClass}
            onChange={(event) =>
              setValue({ ...value, effectiveFrom: new Date(event.target.value).toISOString() })
            }
            required
            type="datetime-local"
            value={localDate(value.effectiveFrom)}
          />
        </Field>
        <Field label="Có hiệu lực đến">
          <input
            className={inputClass}
            onChange={(event) =>
              setValue({
                ...value,
                effectiveUntil: event.target.value
                  ? new Date(event.target.value).toISOString()
                  : null,
              })
            }
            type="datetime-local"
            value={value.effectiveUntil ? localDate(value.effectiveUntil) : ''}
          />
        </Field>
      </div>
      <Field label="Mô tả">
        <textarea
          className={`${inputClass} mt-4 h-24 py-2`}
          onChange={(event) => setValue({ ...value, description: event.target.value })}
          required
          value={value.description}
        />
      </Field>
      <fieldset className="mt-6 border-y py-5">
        <legend className="font-semibold">Chính sách tính điểm và trạng thái</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(['baseScore', 'minimumScore', 'minimumConfidence'] as const).map((key) => (
            <Field key={key} label={policyFieldLabels[key]}>
              <input
                className={inputClass}
                max="100"
                min="0"
                onChange={(event) =>
                  setValue({
                    ...value,
                    policyConfig: { ...value.policyConfig, [key]: Number(event.target.value) },
                  })
                }
                type="number"
                value={value.policyConfig[key]}
              />
            </Field>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <Field
              key={category}
              label={`Giới hạn ${getStatusLabel(category).toLocaleLowerCase('vi-VN')}`}
            >
              <input
                className={inputClass}
                min="0"
                onChange={(event) =>
                  setValue({
                    ...value,
                    policyConfig: {
                      ...value.policyConfig,
                      categoryCaps: {
                        ...value.policyConfig.categoryCaps,
                        [category]: Number(event.target.value),
                      },
                    },
                  })
                }
                type="number"
                value={value.policyConfig.categoryCaps[category]}
              />
            </Field>
          ))}
        </div>
      </fieldset>
      <div className="mt-6 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Định nghĩa quy tắc</h3>
          <p className="text-sm text-muted-foreground">Quy tắc chạy theo thứ tự hiển thị.</p>
        </div>
        <button
          className={buttonClass}
          onClick={() =>
            setValue({ ...value, rules: [...value.rules, defaultRule(value.rules.length + 1)] })
          }
          type="button"
        >
          <Plus aria-hidden="true" className="size-4" /> Thêm quy tắc
        </button>
      </div>
      {duplicateCodes.length > 0 ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          Mã quy tắc phải duy nhất: {duplicateCodes.join(', ')}.
        </p>
      ) : null}
      <div className="mt-4 space-y-4">
        {value.rules.map((rule, index) => (
          <RuleEditor
            index={index}
            key={`${index}-${rule.code}`}
            move={move}
            remove={() =>
              setValue({
                ...value,
                rules: value.rules
                  .filter((_, itemIndex) => itemIndex !== index)
                  .map((item, order) => ({ ...item, evaluationOrder: order + 1 })),
              })
            }
            rule={rule}
            update={(next) => updateRule(index, next)}
          />
        ))}
      </div>
      <button
        className={`${primaryButtonClass} mt-6`}
        disabled={pending || duplicateCodes.length > 0}
        type="submit"
      >
        {pending ? 'Đang lưu...' : initial ? 'Lưu bản nháp' : 'Tạo bản nháp'}
      </button>
    </form>
  );
}

function RuleEditor({
  index,
  move,
  remove,
  rule,
  update,
}: Readonly<{
  index: number;
  move(index: number, direction: -1 | 1): void;
  remove(): void;
  rule: SafetyRuleInput;
  update(rule: SafetyRuleInput): void;
}>) {
  const penalty =
    rule.condition.evaluator === 'FINDING_CODE' ||
    rule.condition.evaluator === 'BATTERY_CONFIDENCE';
  const penaltyCondition = penalty
    ? (rule.condition as Extract<SafetyRuleCondition, { aggregation: string }>)
    : null;
  return (
    <fieldset className="rounded-md border p-4">
      <legend className="px-2 text-sm font-semibold">Quy tắc {index + 1}</legend>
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
        <Field label="Mã quy tắc">
          <input
            className={inputClass}
            onChange={(event) => update({ ...rule, code: event.target.value })}
            required
            value={rule.code}
          />
        </Field>
        <Field label="Danh mục">
          <select
            className={inputClass}
            onChange={(event) =>
              update({ ...rule, category: event.target.value as SafetyRuleInput['category'] })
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
        <Field label="Loại quy tắc">
          <select
            className={inputClass}
            onChange={(event) => {
              const type = event.target.value as SafetyRuleInput['type'];
              const isPenalty = type === 'SCORE_PENALTY';
              update({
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
              });
            }}
            value={rule.type}
          >
            <option value="HARD_BLOCKER">Vấn đề chặn bắt buộc</option>
            <option value="SCORE_PENALTY">Trừ điểm</option>
          </select>
        </Field>
        <Field label="Bộ đánh giá">
          <select
            className={inputClass}
            onChange={(event) =>
              update({
                ...rule,
                condition: penaltyCondition
                  ? {
                      ...penaltyCondition,
                      evaluator: event.target.value as 'BATTERY_CONFIDENCE' | 'FINDING_CODE',
                    }
                  : {
                      evaluator: event.target.value as 'WEATHER_SUSTAINED_WIND_LIMIT',
                      schemaVersion: rule.condition.schemaVersion,
                    },
              })
            }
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
        <Field label="Mức độ">
          <select
            className={inputClass}
            onChange={(event) =>
              update({ ...rule, severity: event.target.value as SafetyRuleInput['severity'] })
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
            onChange={(event) => update({ ...rule, enabled: event.target.checked })}
            type="checkbox"
          />{' '}
          Đã bật
        </label>
      </div>
      {penaltyCondition ? (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Field label="Điểm trừ cơ sở">
            <input
              className={inputClass}
              min="0"
              onChange={(event) =>
                update({
                  ...rule,
                  condition: { ...penaltyCondition, basePenalty: Number(event.target.value) },
                })
              }
              type="number"
              value={penaltyCondition.basePenalty}
            />
          </Field>
          <Field label="Điểm trừ tối đa">
            <input
              className={inputClass}
              min="0"
              onChange={(event) =>
                update({
                  ...rule,
                  condition: { ...penaltyCondition, maximumPenalty: Number(event.target.value) },
                })
              }
              type="number"
              value={penaltyCondition.maximumPenalty}
            />
          </Field>
          <Field label="Mã phát hiện (phân cách bằng dấu phẩy)">
            <input
              className={inputClass}
              onChange={(event) =>
                update({
                  ...rule,
                  condition: {
                    ...penaltyCondition,
                    findingCodes: event.target.value
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean),
                  },
                })
              }
              value={penaltyCondition.findingCodes?.join(', ') ?? ''}
            />
          </Field>
        </div>
      ) : null}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Field label="Mã lý do">
          <input
            className={inputClass}
            onChange={(event) => update({ ...rule, reasonCode: event.target.value })}
            required
            value={rule.reasonCode}
          />
        </Field>
        <Field label="Thông báo">
          <input
            className={inputClass}
            onChange={(event) => update({ ...rule, message: event.target.value })}
            required
            value={rule.message}
          />
        </Field>
      </div>
      <Field label="Khuyến nghị">
        <textarea
          className={`${inputClass} mt-4 h-20 py-2`}
          onChange={(event) => update({ ...rule, recommendation: event.target.value })}
          required
          value={rule.recommendation}
        />
      </Field>
    </fieldset>
  );
}

function Field({ children, label }: Readonly<{ children: ReactNode; label: string }>) {
  const generatedId = useId();
  const fieldId = `safety-rule-${generatedId.replaceAll(':', '')}`;
  const control = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id: fieldId })
    : children;
  return (
    <div className="block text-sm font-medium">
      <label htmlFor={fieldId}>{label}</label>
      <span className="mt-1 block">{control}</span>
    </div>
  );
}
