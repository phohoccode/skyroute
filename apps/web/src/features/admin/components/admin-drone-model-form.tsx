'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import type { AdminDroneModel, DroneModelInput } from '@web/features/admin/api/admin-api';
import { inputClass, primaryButtonClass } from '@web/features/admin/components/admin-ui';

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
  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Manufacturer
          <input
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity}
            {...form.register('manufacturer')}
          />
          {form.formState.errors.manufacturer ? (
            <span className="mt-1 block text-xs text-destructive">
              {form.formState.errors.manufacturer.message}
            </span>
          ) : null}
        </label>
        <label className="text-sm font-medium">
          Model name
          <input
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity}
            {...form.register('modelName')}
          />
          {form.formState.errors.modelName ? (
            <span className="mt-1 block text-xs text-destructive">
              {form.formState.errors.modelName.message}
            </span>
          ) : null}
        </label>
        <label className="text-sm font-medium">
          Version
          <input
            className={`${inputClass} mt-1`}
            disabled={lockedIdentity}
            inputMode="numeric"
            type="number"
            {...form.register('version')}
          />
          {form.formState.errors.version ? (
            <span className="mt-1 block text-xs text-destructive">
              Enter a positive whole number.
            </span>
          ) : null}
        </label>
        {fields.map(([name, label, unit]) => (
          <label className="text-sm font-medium" key={name}>
            {label} ({unit})
            <input
              className={`${inputClass} mt-1`}
              inputMode="decimal"
              min={name === 'maxWindSpeedMps' ? 0 : undefined}
              step="any"
              type="number"
              {...form.register(name)}
            />
            {form.formState.errors[name] ? (
              <span className="mt-1 block text-xs text-destructive">
                Enter a valid {label.toLowerCase()}.
              </span>
            ) : null}
          </label>
        ))}
      </div>
      <button className={primaryButtonClass} disabled={pending} type="submit">
        {pending ? 'Saving...' : model ? 'Save draft' : 'Create draft'}
      </button>
    </form>
  );
}
