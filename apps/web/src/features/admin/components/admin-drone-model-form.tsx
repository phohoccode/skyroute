'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import { useForm } from 'react-hook-form';

import {
  FormErrorSummary,
  FormField,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
import { Button } from '@web/components/ui/button';
import {
  getAdminFieldError,
  type AdminDroneModel,
  type DroneModelInput,
} from '@web/features/admin/api/admin-api';
import { inputClass } from '@web/features/admin/components/admin-ui';
import {
  DRONE_MODEL_DEFAULT_VALUES,
  droneModelSchema,
  type DroneModelFormValues,
} from '@web/features/admin/validation/drone-model-schema';

const fields = [
  ['weightKg', 'Khối lượng', 'kg', 'Ví dụ: 0.249'],
  ['cruiseSpeedMps', 'Tốc độ bay hành trình', 'm/s', 'Ví dụ: 6'],
  ['maxSpeedMps', 'Tốc độ bay tối đa', 'm/s', 'Ví dụ: 16'],
  ['maxWindSpeedMps', 'Khả năng chịu gió tối đa', 'm/s', 'Ví dụ: 10.7'],
  ['nominalFlightMinutes', 'Thời gian bay tối đa', 'phút', 'Ví dụ: 34'],
] as const;

function valuesFromModel(model: AdminDroneModel): DroneModelFormValues {
  return {
    manufacturer: model.manufacturer,
    modelName: model.modelName,
    version: model.version,
    weightKg: Number(model.weightKg),
    cruiseSpeedMps: Number(model.cruiseSpeedMps),
    maxSpeedMps: Number(model.maxSpeedMps),
    maxWindSpeedMps: Number(model.maxWindSpeedMps),
    nominalFlightMinutes: Number(model.nominalFlightMinutes),
  };
}

export function AdminDroneModelForm({
  formId,
  model,
  pending,
  serverError,
  showSubmitButton = true,
  submit,
}: Readonly<{
  formId?: string;
  model?: AdminDroneModel;
  pending: boolean;
  serverError?: unknown;
  showSubmitButton?: boolean;
  submit(input: DroneModelInput): void;
}>) {
  const form = useForm<DroneModelFormValues>({
    resolver: zodResolver(droneModelSchema),
    defaultValues: model === undefined ? DRONE_MODEL_DEFAULT_VALUES : valuesFromModel(model),
  });
  const lockedIdentity = model !== undefined;
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const submitLockedRef = useRef(false);
  const validationErrors: readonly FormValidationIssue[] = [
    ['manufacturer', 'Hãng sản xuất', 'drone-model-manufacturer'],
    ['modelName', 'Tên mẫu drone', 'drone-model-name'],
    ['version', 'Phiên bản mẫu', 'drone-model-version'],
    ['weightKg', 'Khối lượng', 'drone-model-weightKg'],
    ['cruiseSpeedMps', 'Tốc độ hành trình', 'drone-model-cruiseSpeedMps'],
    ['maxSpeedMps', 'Tốc độ tối đa', 'drone-model-maxSpeedMps'],
    ['maxWindSpeedMps', 'Tốc độ gió tối đa', 'drone-model-maxWindSpeedMps'],
    ['nominalFlightMinutes', 'Thời gian bay danh định', 'drone-model-nominalFlightMinutes'],
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = form.formState.errors[field as keyof DroneModelFormValues]?.message;
    return typeof message === 'string'
      ? [{ id: `drone-model-${field}`, itemLabel, message, targetId }]
      : [];
  });

  useEffect(() => {
    if (!pending) submitLockedRef.current = false;
  }, [pending]);

  useEffect(() => {
    const fieldError = getAdminFieldError(serverError, 'drone-model');
    if (fieldError !== null) {
      form.setError('version', { message: fieldError.message, type: 'server' });
    }
  }, [form, serverError]);

  function submitOnce(input: DroneModelInput): void {
    if (submitLockedRef.current) return;
    submitLockedRef.current = true;
    submit(input);
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    void form.handleSubmit(submitOnce)(event);
  }

  return (
    <form className="grid gap-4" id={formId} noValidate onSubmit={handleFormSubmit}>
      {form.formState.isSubmitted ? (
        <FormErrorSummary errors={validationErrors} summaryRef={validationSummaryRef} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          error={form.formState.errors.manufacturer?.message}
          id="drone-model-manufacturer"
          label="Hãng sản xuất"
        >
          <input
            className={inputClass}
            disabled={lockedIdentity || pending}
            placeholder="Ví dụ: DJI"
            {...form.register('manufacturer')}
          />
        </FormField>
        <FormField
          error={form.formState.errors.modelName?.message}
          id="drone-model-name"
          label="Tên mẫu drone"
        >
          <input
            className={inputClass}
            disabled={lockedIdentity || pending}
            placeholder="Ví dụ: Mini 4 Pro"
            {...form.register('modelName')}
          />
        </FormField>
        <FormField
          error={form.formState.errors.version?.message}
          id="drone-model-version"
          label="Phiên bản mẫu"
        >
          <input
            className={inputClass}
            disabled={lockedIdentity || pending}
            inputMode="numeric"
            placeholder="Ví dụ: 1"
            type="number"
            {...form.register('version', { valueAsNumber: true })}
          />
        </FormField>
        {fields.map(([name, label, unit, placeholder]) => {
          const fieldId = `drone-model-${name}`;
          const error = form.formState.errors[name];
          return (
            <FormField error={error?.message} id={fieldId} key={name} label={`${label} (${unit})`}>
              <input
                className={inputClass}
                disabled={pending}
                inputMode="decimal"
                min={name === 'maxWindSpeedMps' ? 0 : undefined}
                placeholder={placeholder}
                step="any"
                type="number"
                {...form.register(name, { valueAsNumber: true })}
              />
            </FormField>
          );
        })}
      </div>
      {showSubmitButton ? (
        <Button
          pending={pending}
          pendingLabel={model ? 'Đang lưu...' : 'Đang tạo...'}
          type="submit"
          variant="primary"
        >
          {model ? 'Lưu bản nháp' : 'Tạo bản nháp'}
        </Button>
      ) : null}
    </form>
  );
}
