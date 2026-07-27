'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useRef } from 'react';
import { z } from 'zod';

import type { AdminDroneModel, DroneModelInput } from '@web/features/admin/api/admin-api';
import { inputClass, primaryButtonClass } from '@web/features/admin/components/admin-ui';
import { ValidationSummary } from '@web/components/shared/accessibility';

const positive = z.coerce.number().finite().positive().max(100000);
const schema = z.object({
  manufacturer: z.string().trim().min(1, 'Manufacturer is required.').max(120),
  modelName: z.string().trim().min(1, 'Model name is required.').max(120),
  version: z.coerce.number().int().positive(),
  weightKg: positive,
  cruiseSpeedMps: positive,
  maxSpeedMps: positive,
  maxWindSpeedMps: z.coerce.number().finite().min(0).max(100000),
  nominalFlightMinutes: positive,
});

type Values = z.input<typeof schema>;
const fields = [
  ['weightKg', 'Weight', 'kg'],
  ['cruiseSpeedMps', 'Cruise speed', 'm/s'],
  ['maxSpeedMps', 'Maximum speed', 'm/s'],
  ['maxWindSpeedMps', 'Maximum wind speed', 'm/s'],
  ['nominalFlightMinutes', 'Nominal flight time', 'minutes'],
] as const;

export function AdminDroneModelForm({
  model,
  pending,
  submit,
}: Readonly<{ model?: AdminDroneModel; pending: boolean; submit(input: DroneModelInput): void }>) {
  const form = useForm<Values, unknown, DroneModelInput>({
    resolver: zodResolver(schema),
    defaultValues: model
      ? {
          manufacturer: model.manufacturer,
          modelName: model.modelName,
          version: model.version,
          weightKg: Number(model.weightKg),
          cruiseSpeedMps: Number(model.cruiseSpeedMps),
          maxSpeedMps: Number(model.maxSpeedMps),
          maxWindSpeedMps: Number(model.maxWindSpeedMps),
          nominalFlightMinutes: Number(model.nominalFlightMinutes),
        }
      : {
          manufacturer: '',
          modelName: '',
          version: 1,
          weightKg: 1,
          cruiseSpeedMps: 1,
          maxSpeedMps: 1,
          maxWindSpeedMps: 0,
          nominalFlightMinutes: 1,
        },
  });
  const lockedIdentity = model !== undefined;
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const validationErrors = Object.values(form.formState.errors).flatMap((error) =>
    typeof error?.message === 'string' ? [error.message] : [],
  );
  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      {form.formState.isSubmitted ? (
        <ValidationSummary errors={validationErrors} summaryRef={validationSummaryRef} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="text-sm font-medium">
          <label htmlFor="drone-model-manufacturer">Manufacturer</label>
          <input
            aria-describedby={
              form.formState.errors.manufacturer ? 'drone-model-manufacturer-error' : undefined
            }
            aria-invalid={form.formState.errors.manufacturer ? true : undefined}
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity}
            id="drone-model-manufacturer"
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
          <label htmlFor="drone-model-name">Model name</label>
          <input
            aria-describedby={
              form.formState.errors.modelName ? 'drone-model-name-error' : undefined
            }
            aria-invalid={form.formState.errors.modelName ? true : undefined}
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity}
            id="drone-model-name"
            {...form.register('modelName')}
          />
          {form.formState.errors.modelName ? (
            <span className="mt-1 block text-xs text-destructive" id="drone-model-name-error">
              {form.formState.errors.modelName.message}
            </span>
          ) : null}
        </div>
        <div className="text-sm font-medium">
          <label htmlFor="drone-model-version">Version</label>
          <input
            aria-describedby={
              form.formState.errors.version ? 'drone-model-version-error' : undefined
            }
            aria-invalid={form.formState.errors.version ? true : undefined}
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity}
            id="drone-model-version"
            inputMode="numeric"
            type="number"
            {...form.register('version')}
          />
          {form.formState.errors.version ? (
            <span className="mt-1 block text-xs text-destructive" id="drone-model-version-error">
              Enter a positive whole number.
            </span>
          ) : null}
        </div>
        {fields.map(([name, label, unit]) => {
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
                id={fieldId}
                inputMode="decimal"
                min={name === 'maxWindSpeedMps' ? 0 : undefined}
                step="any"
                type="number"
                {...form.register(name)}
              />
              {error ? (
                <span className="mt-1 block text-xs text-destructive" id={errorId}>
                  Enter a valid {label.toLowerCase()}.
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <button className={primaryButtonClass} disabled={pending} type="submit">
        {pending ? 'Saving...' : model ? 'Save draft' : 'Create draft'}
      </button>
    </form>
  );
}
