'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import { useForm } from 'react-hook-form';

import { ValidationSummary } from '@web/components/shared/accessibility';
import { Button } from '@web/components/ui/button';
import type { AdminDroneModel, DroneModelInput } from '@web/features/admin/api/admin-api';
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
  showSubmitButton = true,
  submit,
}: Readonly<{
  formId?: string;
  model?: AdminDroneModel;
  pending: boolean;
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
  const validationErrors = Object.values(form.formState.errors).flatMap((error) =>
    typeof error?.message === 'string' ? [error.message] : [],
  );

  useEffect(() => {
    if (!pending) submitLockedRef.current = false;
  }, [pending]);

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
        <ValidationSummary errors={validationErrors} summaryRef={validationSummaryRef} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="text-sm font-medium">
          <label htmlFor="drone-model-manufacturer">Hãng sản xuất</label>
          <input
            aria-describedby={
              form.formState.errors.manufacturer ? 'drone-model-manufacturer-error' : undefined
            }
            aria-invalid={form.formState.errors.manufacturer ? true : undefined}
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity || pending}
            id="drone-model-manufacturer"
            placeholder="Ví dụ: DJI"
            {...form.register('manufacturer')}
          />
          {form.formState.errors.manufacturer ? (
            <span
              className="mt-1 block text-xs text-destructive"
              id="drone-model-manufacturer-error"
            >
              {form.formState.errors.manufacturer.message}
            </span>
          ) : null}
        </div>
        <div className="text-sm font-medium">
          <label htmlFor="drone-model-name">Tên mẫu drone</label>
          <input
            aria-describedby={
              form.formState.errors.modelName ? 'drone-model-name-error' : undefined
            }
            aria-invalid={form.formState.errors.modelName ? true : undefined}
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity || pending}
            id="drone-model-name"
            placeholder="Ví dụ: Mini 4 Pro"
            {...form.register('modelName')}
          />
          {form.formState.errors.modelName ? (
            <span className="mt-1 block text-xs text-destructive" id="drone-model-name-error">
              {form.formState.errors.modelName.message}
            </span>
          ) : null}
        </div>
        <div className="text-sm font-medium">
          <label htmlFor="drone-model-version">Phiên bản mẫu</label>
          <input
            aria-describedby={
              form.formState.errors.version ? 'drone-model-version-error' : undefined
            }
            aria-invalid={form.formState.errors.version ? true : undefined}
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity || pending}
            id="drone-model-version"
            inputMode="numeric"
            placeholder="Ví dụ: 1"
            type="number"
            {...form.register('version', { valueAsNumber: true })}
          />
          {form.formState.errors.version ? (
            <span className="mt-1 block text-xs text-destructive" id="drone-model-version-error">
              {form.formState.errors.version.message}
            </span>
          ) : null}
        </div>
        {fields.map(([name, label, unit, placeholder]) => {
          const fieldId = `drone-model-${name}`;
          const errorId = `${fieldId}-error`;
          const error = form.formState.errors[name];
          return (
            <div className="text-sm font-medium" key={name}>
              <label htmlFor={fieldId}>
                {label} ({unit})
              </label>
              <input
                aria-describedby={error ? errorId : undefined}
                aria-invalid={error ? true : undefined}
                className={`${inputClass} mt-1`}
                disabled={pending}
                id={fieldId}
                inputMode="decimal"
                min={name === 'maxWindSpeedMps' ? 0 : undefined}
                placeholder={placeholder}
                step="any"
                type="number"
                {...form.register(name, { valueAsNumber: true })}
              />
              {error ? (
                <span className="mt-1 block text-xs text-destructive" id={errorId}>
                  {error.message}
                </span>
              ) : null}
            </div>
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
