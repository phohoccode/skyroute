'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { LoaderCircle, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';

import { getDroneErrorMessage } from '../errors/drone-error-messages';
import { formatMetric } from '../drone-presentations';
import type { DroneFormValues, DroneMode, DroneModel, DronePayload, UserDrone } from '../types';
import { droneFormSchema } from '../validation/drone-schemas';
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
import { cn } from '@web/lib/utils';

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

function getDroneFormValues(drone: UserDrone | null): DroneFormValues {
  if (drone?.configuration.type === 'STANDARD') {
    const model = drone.configuration.droneModel;

    return {
      mode: 'STANDARD',
      displayName: drone.displayName,
      droneModelId: model.id,
      weightKg: Number(model.weightKg),
      cruiseSpeedMps: Number(model.cruiseSpeedMps),
      maxSpeedMps: Number(model.maxSpeedMps),
      maxWindSpeedMps: Number(model.maxWindSpeedMps),
      nominalFlightMinutes: Number(model.nominalFlightMinutes),
    };
  }

  if (drone?.configuration.type === 'CUSTOM') {
    return {
      mode: 'CUSTOM',
      displayName: drone.displayName,
      droneModelId: '',
      ...drone.configuration.specs,
    };
  }

  return {
    mode: 'STANDARD',
    displayName: '',
    droneModelId: '',
    weightKg: 1,
    cruiseSpeedMps: 1,
    maxSpeedMps: 1,
    maxWindSpeedMps: 0,
    nominalFlightMinutes: 1,
  };
}

function toDronePayload(input: DroneFormValues): DronePayload {
  if (input.mode === 'STANDARD') {
    return { displayName: input.displayName.trim(), droneModelId: input.droneModelId };
  }

  return {
    displayName: input.displayName.trim(),
    customSpecs: {
      weightKg: input.weightKg,
      cruiseSpeedMps: input.cruiseSpeedMps,
      maxSpeedMps: input.maxSpeedMps,
      maxWindSpeedMps: input.maxWindSpeedMps,
      nominalFlightMinutes: input.nominalFlightMinutes,
    },
  };
}

type DroneFormDialogProps = Readonly<{
  drone: UserDrone | null;
  isCatalogLoading: boolean;
  isSaving: boolean;
  models: readonly DroneModel[];
  onClose(): void;
  onSave(droneId: string | null, payload: DronePayload): Promise<void>;
}>;

export function DroneFormDialog({
  drone,
  isCatalogLoading,
  isSaving,
  models,
  onClose,
  onSave,
}: DroneFormDialogProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const form = useForm<DroneFormValues>({
    resolver: zodResolver(droneFormSchema),
    defaultValues: getDroneFormValues(drone),
  });
  const mode = useWatch({ control: form.control, name: 'mode' });
  const selectedModelId = useWatch({ control: form.control, name: 'droneModelId' });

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
          await onSave(drone?.id ?? null, toDronePayload(droneFormSchema.parse(input)));
        } catch (error) {
          setSubmitError(getDroneErrorMessage(error, 'save'));
        } finally {
          release();
        }
      },
      () => release(),
    )(event);
  };

  const setMode = (nextMode: DroneMode) => {
    form.setValue('mode', nextMode, { shouldValidate: true });
    setSubmitError(null);
  };

  const modelError = form.formState.errors.droneModelId?.message;
  const validationIssues: readonly FormValidationIssue[] = [
    ['displayName', 'Tên drone', 'drone-display-name'],
    ...(mode === 'STANDARD'
      ? ([['droneModelId', 'Mẫu drone', 'drone-model']] as const)
      : ([
          ['weightKg', 'Khối lượng', 'custom-weightKg'],
          ['cruiseSpeedMps', 'Tốc độ hành trình', 'custom-cruiseSpeedMps'],
          ['maxSpeedMps', 'Tốc độ tối đa', 'custom-maxSpeedMps'],
          ['maxWindSpeedMps', 'Tốc độ gió tối đa', 'custom-maxWindSpeedMps'],
          ['nominalFlightMinutes', 'Thời gian bay danh định', 'custom-nominalFlightMinutes'],
        ] as const)),
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = form.formState.errors[field as keyof DroneFormValues]?.message;
    return typeof message === 'string'
      ? [{ id: `drone-${field}`, itemLabel, message, targetId }]
      : [];
  });

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent closeDisabled={isSaving} size="lg">
        <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>
              {drone === null ? 'Thêm drone' : `Chỉnh sửa ${drone.displayName}`}
            </DialogTitle>
            <DialogDescription>
              Chọn mẫu đang hoạt động trong danh mục hoặc tự cung cấp đầy đủ cấu hình.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {form.formState.isSubmitted ? (
              <FormErrorSummary errors={validationIssues} summaryRef={validationSummaryRef} />
            ) : null}
            <fieldset disabled={isSaving}>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium" htmlFor="drone-display-name">
                    Tên drone
                  </label>
                  <input
                    className={inputClassName}
                    id="drone-display-name"
                    aria-describedby={
                      form.formState.errors.displayName === undefined
                        ? undefined
                        : 'drone-display-name-error'
                    }
                    aria-invalid={
                      form.formState.errors.displayName === undefined ? undefined : true
                    }
                    {...form.register('displayName')}
                  />
                  <FieldErrorMessage
                    id="drone-display-name-error"
                    message={form.formState.errors.displayName?.message}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <p className="text-sm font-medium" id="drone-configuration-label">
                    Loại cấu hình
                  </p>
                  <div
                    aria-labelledby="drone-configuration-label"
                    className="inline-flex rounded-md border p-1"
                    role="group"
                  >
                    <button
                      aria-pressed={mode === 'STANDARD'}
                      className={cn(
                        'min-h-11 rounded-sm px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        mode === 'STANDARD'
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:bg-muted',
                      )}
                      onClick={() => setMode('STANDARD')}
                      type="button"
                    >
                      Mẫu tiêu chuẩn
                    </button>
                    <button
                      aria-pressed={mode === 'CUSTOM'}
                      className={cn(
                        'min-h-11 rounded-sm px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        mode === 'CUSTOM'
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:bg-muted',
                      )}
                      onClick={() => setMode('CUSTOM')}
                      type="button"
                    >
                      Cấu hình tùy chỉnh
                    </button>
                  </div>
                </div>
                {mode === 'STANDARD' ? (
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-medium" htmlFor="drone-model">
                      Mẫu đang hoạt động trong danh mục
                    </label>
                    <select
                      className={inputClassName}
                      disabled={isCatalogLoading || models.length === 0}
                      id="drone-model"
                      aria-describedby={modelError === undefined ? undefined : 'drone-model-error'}
                      aria-invalid={modelError === undefined ? undefined : true}
                      {...form.register('droneModelId')}
                    >
                      <option value="">
                        {isCatalogLoading ? 'Đang tải mẫu drone...' : 'Chọn mẫu drone'}
                      </option>
                      {models.map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.manufacturer} {model.modelName} v{model.version}
                        </option>
                      ))}
                    </select>
                    {isCatalogLoading ? (
                      <p className="text-sm text-muted-foreground">
                        Đang tải mẫu drone đang hoạt động...
                      </p>
                    ) : null}
                    {!isCatalogLoading && models.length === 0 ? (
                      <p className="text-sm text-muted-foreground" role="status">
                        Không có mẫu drone đang hoạt động. Hãy dùng cấu hình tùy chỉnh hoặc thử lại
                        sau.
                      </p>
                    ) : null}
                    <FieldErrorMessage id="drone-model-error" message={modelError} />
                    {models.length > 0 ? (
                      <ModelSpecifications
                        model={models.find((item) => item.id === selectedModelId)}
                      />
                    ) : null}
                  </div>
                ) : (
                  <CustomSpecificationsFields form={form} />
                )}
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
                <Plus aria-hidden="true" className="size-4" />
              )}
              {isSaving ? 'Đang lưu...' : drone === null ? 'Thêm drone' : 'Lưu drone'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ModelSpecifications({ model }: Readonly<{ model: DroneModel | undefined }>) {
  if (model === undefined) {
    return null;
  }

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-muted p-3 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Nhà sản xuất</dt>
        <dd>{model.manufacturer}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Mẫu</dt>
        <dd>
          {model.modelName} v{model.version}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Khối lượng</dt>
        <dd>{formatMetric(model.weightKg, 'kg')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Tốc độ hành trình</dt>
        <dd>{formatMetric(model.cruiseSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Tốc độ tối đa</dt>
        <dd>{formatMetric(model.maxSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Thời gian bay</dt>
        <dd>{formatMetric(model.nominalFlightMinutes, 'phút')}</dd>
      </div>
    </dl>
  );
}

function CustomSpecificationsFields({ form }: Readonly<{ form: UseFormReturn<DroneFormValues> }>) {
  const fields: readonly Readonly<{
    id: keyof Pick<
      DroneFormValues,
      'weightKg' | 'cruiseSpeedMps' | 'maxSpeedMps' | 'maxWindSpeedMps' | 'nominalFlightMinutes'
    >;
    label: string;
    unit: string;
  }>[] = [
    { id: 'weightKg', label: 'Khối lượng', unit: 'kg' },
    { id: 'cruiseSpeedMps', label: 'Tốc độ hành trình', unit: 'm/s' },
    { id: 'maxSpeedMps', label: 'Tốc độ tối đa', unit: 'm/s' },
    { id: 'maxWindSpeedMps', label: 'Tốc độ gió tối đa', unit: 'm/s' },
    { id: 'nominalFlightMinutes', label: 'Thời gian bay danh định', unit: 'phút' },
  ];

  return (
    <div className="space-y-3 md:col-span-2">
      <p className="text-sm font-medium">Cấu hình do bạn cung cấp</p>
      <p className="text-sm text-muted-foreground">
        Cấu hình tùy chỉnh yêu cầu đầy đủ mọi thông số.
      </p>
      <div className="grid gap-5 sm:grid-cols-2">
        {fields.map((field) => {
          const error = form.formState.errors[field.id]?.message;
          const errorId = `custom-${field.id}-error`;

          return (
            <div className="space-y-2" key={field.id}>
              <label className="text-sm font-medium" htmlFor={`custom-${field.id}`}>
                {field.label} ({field.unit})
              </label>
              <input
                className={inputClassName}
                id={`custom-${field.id}`}
                min="0"
                step="any"
                type="number"
                aria-describedby={error === undefined ? undefined : errorId}
                aria-invalid={error === undefined ? undefined : true}
                {...form.register(field.id, { valueAsNumber: true })}
              />
              <FieldErrorMessage id={errorId} message={error} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
