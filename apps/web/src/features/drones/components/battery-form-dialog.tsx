'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { BatteryCharging, LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';

import { getDroneErrorMessage } from '../errors/drone-error-messages';
import type { Battery, BatteryFormValues, BatteryPayload, UserDrone } from '../types';
import { batteryFormSchema } from '../validation/drone-schemas';
import { acquireFormSubmitLock } from './form-submit-lock';
import {
  FieldErrorMessage,
  FormErrorSummary,
  FormLevelError,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
import { buttonStyles } from '@web/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { fieldControlStyles } from '@web/components/ui/form-controls';

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

function getBatteryFormValues(
  battery: Battery | null,
  selectedDroneId: string | null,
): BatteryFormValues {
  return {
    userDroneId: battery?.userDroneId ?? selectedDroneId ?? '',
    name: battery?.name ?? '',
    capacityMilliampHours: Number(
      battery?.effectiveSpecifications.capacity.nominalMilliampHours ?? 1,
    ),
    healthPercent: Number(battery?.effectiveSpecifications.healthPercent ?? 100),
    cycleCount: battery?.cycleCount ?? undefined,
  };
}

function toBatteryPayload(input: BatteryFormValues): BatteryPayload {
  return {
    name: input.name.trim(),
    capacityMilliampHours: input.capacityMilliampHours,
    healthPercent: input.healthPercent,
    ...(input.cycleCount === undefined ? {} : { cycleCount: input.cycleCount }),
  };
}

type BatteryFormDialogProps = Readonly<{
  battery: Battery | null;
  drones: readonly UserDrone[];
  isSaving: boolean;
  selectedDroneId: string | null;
  onClose(): void;
  onSave(batteryId: string | null, droneId: string, payload: BatteryPayload): Promise<void>;
}>;

export function BatteryFormDialog({
  battery,
  drones,
  isSaving,
  selectedDroneId,
  onClose,
  onSave,
}: BatteryFormDialogProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const form = useForm<BatteryFormValues>({
    resolver: zodResolver(batteryFormSchema),
    defaultValues: getBatteryFormValues(battery, selectedDroneId),
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const release = acquireFormSubmitLock(event.currentTarget);

    if (release === null) {
      return;
    }

    void form.handleSubmit(
      async (input) => {
        setSubmitError(null);

        try {
          const value = batteryFormSchema.parse(input);
          await onSave(battery?.id ?? null, value.userDroneId, toBatteryPayload(value));
        } catch (error) {
          setSubmitError(getDroneErrorMessage(error, 'save'));
        } finally {
          release();
        }
      },
      () => release(),
    )(event);
  };

  const fieldError = (field: keyof BatteryFormValues) => form.formState.errors[field]?.message;
  const validationIssues: readonly FormValidationIssue[] = [
    ['userDroneId', 'Drone', 'battery-drone'],
    ['name', 'Tên pin', 'battery-name'],
    ['capacityMilliampHours', 'Dung lượng pin', 'battery-capacityMilliampHours'],
    ['healthPercent', 'Tình trạng pin', 'battery-healthPercent'],
    ['cycleCount', 'Số chu kỳ sạc', 'battery-cycleCount'],
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = form.formState.errors[field as keyof BatteryFormValues]?.message;
    return typeof message === 'string'
      ? [{ id: `battery-${field}`, itemLabel, message, targetId }]
      : [];
  });

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent closeDisabled={isSaving} size="lg">
        <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>{battery === null ? 'Thêm pin' : `Chỉnh sửa ${battery.name}`}</DialogTitle>
            <DialogDescription>
              Pin mới mặc định có 100% sức khỏe. Dung lượng sử dụng trong tính toán được xác định từ
              cấu hình của drone đã chọn.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {form.formState.isSubmitted ? (
              <FormErrorSummary errors={validationIssues} summaryRef={validationSummaryRef} />
            ) : null}
            <fieldset disabled={isSaving}>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium" htmlFor="battery-drone">
                    Chọn drone
                  </label>
                  <select
                    className={inputClassName}
                    disabled={battery !== null}
                    id="battery-drone"
                    aria-describedby={
                      fieldError('userDroneId') === undefined ? undefined : 'battery-drone-error'
                    }
                    aria-invalid={fieldError('userDroneId') === undefined ? undefined : true}
                    {...form.register('userDroneId')}
                  >
                    <option value="">Chọn drone đang hoạt động</option>
                    {drones.map((drone) => (
                      <option key={drone.id} value={drone.id}>
                        {drone.displayName}
                      </option>
                    ))}
                  </select>
                  {battery !== null ? (
                    <p className="text-sm text-muted-foreground">
                      Pin vẫn được gán cho drone ban đầu.
                    </p>
                  ) : null}
                  <FieldErrorMessage id="battery-drone-error" message={fieldError('userDroneId')} />
                </div>
                <BatteryInput form={form} id="name" label="Tên/Nhãn pin" type="text" />
                <BatteryInput
                  form={form}
                  id="capacityMilliampHours"
                  label="Dung lượng pin (mAh)"
                  type="number"
                />
                <BatteryInput
                  form={form}
                  id="healthPercent"
                  label="Tình trạng pin (%)"
                  type="number"
                />
                <BatteryInput
                  form={form}
                  id="cycleCount"
                  label="Số chu kỳ sạc (không bắt buộc)"
                  type="number"
                />
              </div>
            </fieldset>
            {submitError === null ? null : <FormLevelError>{submitError}</FormLevelError>}
          </DialogBody>
          <DialogFooter>
            <button
              className={secondaryButtonClassName}
              disabled={isSaving}
              onClick={onClose}
              type="button"
            >
              Hủy
            </button>
            <button className={primaryButtonClassName} disabled={isSaving} type="submit">
              {isSaving ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <BatteryCharging aria-hidden="true" className="size-4" />
              )}
              {isSaving ? 'Đang lưu...' : battery === null ? 'Thêm pin' : 'Lưu pin'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BatteryInput({
  form,
  id,
  label,
  type,
}: Readonly<{
  form: UseFormReturn<BatteryFormValues>;
  id: keyof Pick<
    BatteryFormValues,
    'name' | 'capacityMilliampHours' | 'healthPercent' | 'cycleCount'
  >;
  label: string;
  type: 'number' | 'text';
}>) {
  const error = form.formState.errors[id]?.message;
  const errorId = `battery-${id}-error`;
  const numberOptions =
    type === 'number'
      ? id === 'cycleCount'
        ? { setValueAs: (value: string) => (value === '' ? undefined : Number(value)) }
        : id === 'healthPercent'
          ? { setValueAs: (value: string) => (value === '' ? 100 : Number(value)) }
          : { valueAsNumber: true }
      : undefined;

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={`battery-${id}`}>
        {label}
      </label>
      <input
        className={inputClassName}
        id={`battery-${id}`}
        min={type === 'number' ? '0' : undefined}
        step={id === 'healthPercent' ? '0.01' : id === 'capacityMilliampHours' ? '0.001' : '1'}
        type={type}
        aria-describedby={error === undefined ? undefined : errorId}
        aria-invalid={error === undefined ? undefined : true}
        {...form.register(id, numberOptions)}
      />
      <FieldErrorMessage id={errorId} message={error} />
    </div>
  );
}
