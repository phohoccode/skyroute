'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  BatteryCharging,
  Check,
  ClipboardList,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { FormEvent } from 'react';
import type { UseFormReturn } from 'react-hook-form';

import {
  archiveBattery,
  archiveDrone,
  createBattery,
  createDrone,
  droneQueryKeys,
  getBatteries,
  getDroneModels,
  getDrones,
  updateBattery,
  updateDrone,
} from '../api/drone-api';
import { getDroneErrorMessage } from '../errors/drone-error-messages';
import {
  batterySpecificationSourceLabels,
  formatActiveBatteryCount,
  formatBatteryHealth,
  formatMetric,
  getDroneConfigurationLabel,
  getDroneConfigurationName,
  getInventoryLifecycle,
  inventoryLifecyclePresentations,
} from '../drone-presentations';
import type {
  Battery,
  BatteryFormValues,
  BatteryPayload,
  DroneFormValues,
  DronePayload,
  DroneMode,
  DroneModel,
  UserDrone,
} from '../types';
import { batteryFormSchema, droneFormSchema } from '../validation/drone-schemas';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';
import { cn } from '@web/lib/utils';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import {
  FieldErrorMessage,
  FormErrorSummary,
  FormLevelError,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { StatusBadge } from '@web/components/status/status-badge';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';

type DroneEditor = Readonly<{ drone: UserDrone | null; open: boolean }>;
type BatteryEditor = Readonly<{ battery: Battery | null; open: boolean }>;
type ArchiveTarget =
  | Readonly<{ id: string; kind: 'drone'; name: string }>
  | Readonly<{ id: string; kind: 'battery'; name: string }>;

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });
const cautionButtonClassName = buttonStyles({ variant: 'caution' });
const emptyDrones: readonly UserDrone[] = [];
const emptyBatteries: readonly Battery[] = [];
const submittingForms = new WeakSet<HTMLFormElement>();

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

function toBatteryPayload(input: BatteryFormValues): BatteryPayload {
  return {
    name: input.name.trim(),
    capacityMilliampHours: input.capacityMilliampHours,
    healthPercent: input.healthPercent,
    ...(input.cycleCount === undefined ? {} : { cycleCount: input.cycleCount }),
  };
}

function FieldError({ message, id }: Readonly<{ id: string; message: string | undefined }>) {
  return <FieldErrorMessage id={id} message={message} />;
}

function FormError({ message }: Readonly<{ message: string | null }>) {
  return message === null ? null : <FormLevelError>{message}</FormLevelError>;
}

function LoadingSkeleton({ label }: Readonly<{ label: string }>) {
  return <CollectionSkeleton label={label} />;
}

type DroneFormProps = Readonly<{
  drone: UserDrone | null;
  isCatalogLoading: boolean;
  isSaving: boolean;
  models: readonly DroneModel[];
  onClose(): void;
  onSave(droneId: string | null, payload: DronePayload): Promise<void>;
}>;

function DroneForm({ drone, isCatalogLoading, isSaving, models, onClose, onSave }: DroneFormProps) {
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
    const currentForm = event.currentTarget;

    if (submittingForms.has(currentForm)) {
      return;
    }

    submittingForms.add(currentForm);
    void form.handleSubmit(
      async (input) => {
        setSubmitError(null);

        try {
          await onSave(drone?.id ?? null, toDronePayload(droneFormSchema.parse(input)));
        } catch (error) {
          setSubmitError(getDroneErrorMessage(error, 'save'));
        } finally {
          submittingForms.delete(currentForm);
        }
      },
      () => {
        submittingForms.delete(currentForm);
      },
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
                  <FieldError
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
                    <FieldError id="drone-model-error" message={modelError} />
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
            <FormError message={submitError} />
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
              <FieldError id={errorId} message={error} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

type BatteryFormProps = Readonly<{
  battery: Battery | null;
  drones: readonly UserDrone[];
  isSaving: boolean;
  selectedDroneId: string | null;
  onClose(): void;
  onSave(batteryId: string | null, droneId: string, payload: BatteryPayload): Promise<void>;
}>;

function BatteryForm({
  battery,
  drones,
  isSaving,
  selectedDroneId,
  onClose,
  onSave,
}: BatteryFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const form = useForm<BatteryFormValues>({
    resolver: zodResolver(batteryFormSchema),
    defaultValues: getBatteryFormValues(battery, selectedDroneId),
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const currentForm = event.currentTarget;

    if (submittingForms.has(currentForm)) {
      return;
    }

    submittingForms.add(currentForm);
    void form.handleSubmit(
      async (input) => {
        setSubmitError(null);

        try {
          const value = batteryFormSchema.parse(input);
          await onSave(battery?.id ?? null, value.userDroneId, toBatteryPayload(value));
        } catch (error) {
          setSubmitError(getDroneErrorMessage(error, 'save'));
        } finally {
          submittingForms.delete(currentForm);
        }
      },
      () => {
        submittingForms.delete(currentForm);
      },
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
                  <FieldError id="battery-drone-error" message={fieldError('userDroneId')} />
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
            <FormError message={submitError} />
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
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function DroneCard({
  drone,
  batteryCount,
  onSelect,
  selected,
}: Readonly<{
  batteryCount: number;
  drone: UserDrone;
  onSelect(): void;
  selected: boolean;
}>) {
  const specifications =
    drone.configuration.type === 'STANDARD'
      ? drone.configuration.droneModel
      : drone.configuration.specs;

  return (
    <li>
      <article
        className={cn(
          'rounded-md border bg-card p-4 transition-colors',
          selected && 'border-primary/60 bg-accent/35',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="break-words font-semibold">{drone.displayName}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{getDroneConfigurationName(drone)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {getDroneConfigurationLabel(drone)}
            </p>
          </div>
          <StatusBadge
            presentation={inventoryLifecyclePresentations[getInventoryLifecycle(drone.archived)]}
          />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-3 border-y py-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Khối lượng</dt>
            <dd className="mt-1 font-medium">{formatMetric(specifications.weightKg, 'kg')}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Tốc độ tối đa</dt>
            <dd className="mt-1 font-medium">{formatMetric(specifications.maxSpeedMps, 'm/s')}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Thời gian bay</dt>
            <dd className="mt-1 font-medium">
              {formatMetric(specifications.nominalFlightMinutes, 'phút')}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{formatActiveBatteryCount(batteryCount)}</p>
          <button
            aria-label={`${selected ? 'Đang xem' : 'Xem chi tiết'} ${drone.displayName}`}
            aria-pressed={selected}
            className={cn(
              secondaryButtonClassName,
              selected && 'border-primary bg-accent text-accent-foreground',
            )}
            onClick={onSelect}
            type="button"
          >
            {selected ? <Check aria-hidden="true" className="size-4" /> : null}
            {selected ? 'Đang xem' : 'Xem chi tiết'}
          </button>
        </div>
      </article>
    </li>
  );
}

function BatteryCard({
  battery,
  onArchive,
  onEdit,
}: Readonly<{ battery: Battery; onArchive(): void; onEdit(): void }>) {
  const specs = battery.effectiveSpecifications;

  return (
    <article className="rounded-md border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{battery.name}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Sức khỏe pin:{' '}
            <strong className="font-semibold text-foreground">
              {formatBatteryHealth(specs.healthPercent)}
            </strong>
          </p>
        </div>
        <StatusBadge
          presentation={inventoryLifecyclePresentations[getInventoryLifecycle(battery.archived)]}
        />
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-4 border-y py-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Dung lượng hiệu dụng</dt>
          <dd className="mt-1 font-semibold">
            {formatMetric(specs.capacity.effectiveMilliampHours, specs.capacity.unit)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Thời gian bay</dt>
          <dd className="mt-1 font-semibold">
            {formatMetric(specs.flightTimeBasis.effectiveMinutes, 'phút')}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Số chu kỳ</dt>
          <dd className="mt-1 font-semibold">
            {battery.cycleCount === null
              ? 'Chưa cập nhật'
              : formatMetric(battery.cycleCount, 'chu kỳ')}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Nguồn cấu hình</dt>
          <dd className="mt-1 font-semibold">
            {batterySpecificationSourceLabels[specs.flightTimeBasis.source]}
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          aria-label={`Chỉnh sửa ${battery.name}`}
          className={secondaryButtonClassName}
          disabled={battery.archived}
          onClick={onEdit}
          title="Chỉnh sửa pin"
          type="button"
        >
          <Pencil aria-hidden="true" className="size-4" />
          Chỉnh sửa
        </button>
        <button
          aria-label={`Lưu trữ ${battery.name}`}
          className={cautionButtonClassName}
          disabled={battery.archived}
          onClick={onArchive}
          title="Lưu trữ pin"
          type="button"
        >
          <Archive aria-hidden="true" className="size-4" />
          Lưu trữ
        </button>
      </div>
    </article>
  );
}

function DroneDetail({
  batteries,
  batteriesError,
  batteriesLoading,
  drone,
  onAddBattery,
  onArchiveBattery,
  onArchiveDrone,
  onEditBattery,
  onEditDrone,
  onRetryBatteries,
}: Readonly<{
  batteries: readonly Battery[];
  batteriesError: unknown;
  batteriesLoading: boolean;
  drone: UserDrone | null;
  onAddBattery(): void;
  onArchiveBattery(battery: Battery): void;
  onArchiveDrone(): void;
  onEditBattery(battery: Battery): void;
  onEditDrone(): void;
  onRetryBatteries(): void;
}>) {
  if (drone === null) {
    return (
      <section aria-labelledby="drone-detail-heading" className="min-w-0 lg:border-l lg:pl-6">
        <div className="grid min-h-64 place-items-center rounded-md border border-dashed p-6 text-center">
          <div>
            <ClipboardList aria-hidden="true" className="mx-auto size-7 text-muted-foreground" />
            <h2 className="mt-3 font-semibold" id="drone-detail-heading">
              Chọn một drone
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Xem thông số kỹ thuật và quản lý pin của drone đã chọn.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const specifications =
    drone.configuration.type === 'STANDARD'
      ? drone.configuration.droneModel
      : drone.configuration.specs;
  const activeBatteryCount = batteries.filter((battery) => !battery.archived).length;

  return (
    <section
      aria-labelledby="drone-detail-heading"
      className="min-w-0 space-y-6 lg:border-l lg:pl-6"
    >
      <header className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words text-xl font-semibold" id="drone-detail-heading">
              {drone.displayName}
            </h2>
            <StatusBadge
              presentation={inventoryLifecyclePresentations[getInventoryLifecycle(drone.archived)]}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{getDroneConfigurationName(drone)}</p>
          <p className="mt-1 text-sm text-muted-foreground">{getDroneConfigurationLabel(drone)}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            aria-label={`Chỉnh sửa ${drone.displayName}`}
            className={secondaryButtonClassName}
            disabled={drone.archived}
            onClick={onEditDrone}
            type="button"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Chỉnh sửa
          </button>
          <button
            aria-label={`Lưu trữ ${drone.displayName}`}
            className={cautionButtonClassName}
            disabled={drone.archived}
            onClick={onArchiveDrone}
            type="button"
          >
            <Archive aria-hidden="true" className="size-4" />
            Lưu trữ
          </button>
        </div>
      </header>

      <section aria-labelledby="drone-specifications-heading">
        <h3 className="font-semibold" id="drone-specifications-heading">
          Thông số kỹ thuật
        </h3>
        <dl className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
          <Metric label="Khối lượng" value={formatMetric(specifications.weightKg, 'kg')} />
          <Metric
            label="Tốc độ hành trình"
            value={formatMetric(specifications.cruiseSpeedMps, 'm/s')}
          />
          <Metric label="Tốc độ tối đa" value={formatMetric(specifications.maxSpeedMps, 'm/s')} />
          <Metric
            label="Giới hạn gió"
            value={formatMetric(specifications.maxWindSpeedMps, 'm/s')}
          />
          <Metric
            label="Thời gian bay"
            value={formatMetric(specifications.nominalFlightMinutes, 'phút')}
          />
          <Metric label="Nguồn cấu hình" value={getDroneConfigurationLabel(drone)} />
        </dl>
      </section>

      <section aria-labelledby="battery-list-heading" className="border-t pt-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="font-semibold" id="battery-list-heading">
              Pin
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatActiveBatteryCount(activeBatteryCount)}
            </p>
          </div>
          <button
            className={primaryButtonClassName}
            disabled={drone.archived}
            onClick={onAddBattery}
            type="button"
          >
            <Plus aria-hidden="true" className="size-4" />
            Thêm pin
          </button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Sức khỏe pin cho biết mức độ suy giảm của pin theo thời gian, không phải phần trăm pin còn
          lại.
        </p>

        <div className="mt-5 space-y-4">
          {batteriesLoading ? <LoadingSkeleton label="Đang tải pin" /> : null}
          {batteriesError === null ? null : (
            <QueryError
              message={getDroneErrorMessage(batteriesError, 'load')}
              onRetry={onRetryBatteries}
            />
          )}
          {!batteriesLoading && batteriesError === null && batteries.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center">
              <BatteryCharging
                aria-hidden="true"
                className="mx-auto size-7 text-muted-foreground"
              />
              <h4 className="mt-3 font-semibold">Drone này chưa có pin</h4>
              <p className="mt-1 text-sm text-muted-foreground">
                Thêm pin để có thể chọn drone trong kế hoạch bay và ước tính mức tiêu thụ.
              </p>
            </div>
          ) : null}
          {batteries.map((battery) => (
            <BatteryCard
              battery={battery}
              key={battery.id}
              onArchive={() => onArchiveBattery(battery)}
              onEdit={() => onEditBattery(battery)}
            />
          ))}
        </div>
      </section>
    </section>
  );
}

function Metric({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="border-b pb-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words font-semibold">{value}</dd>
    </div>
  );
}

function QueryError({ message, onRetry }: Readonly<{ message: string; onRetry(): void }>) {
  return (
    <div className="rounded-md border border-destructive/40 p-4" role="alert">
      <p className="font-medium">Không thể tải thông tin này</p>
      <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      <button className={cn(secondaryButtonClassName, 'mt-3')} onClick={onRetry} type="button">
        <RefreshCw aria-hidden="true" className="size-4" />
        Thử lại
      </button>
    </div>
  );
}

export function DroneManagementPage() {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [selectedDroneId, setSelectedDroneId] = useState<string | null>(null);
  const [droneEditor, setDroneEditor] = useState<DroneEditor>({ drone: null, open: false });
  const [batteryEditor, setBatteryEditor] = useState<BatteryEditor>({ battery: null, open: false });
  const [archiveTarget, setArchiveTarget] = useState<ArchiveTarget | null>(null);

  const enabled = state.status === 'authenticated';
  const modelsQuery = useQuery({
    queryKey: droneQueryKeys.models,
    queryFn: () => getDroneModels(request),
    enabled,
    retry: false,
  });
  const dronesQuery = useQuery({
    queryKey: droneQueryKeys.drones,
    queryFn: () => getDrones(request),
    enabled,
    retry: false,
  });
  const batteriesQuery = useQuery({
    queryKey: droneQueryKeys.batteries,
    queryFn: () => getBatteries(request),
    enabled,
    retry: false,
  });
  const drones = dronesQuery.data ?? emptyDrones;
  const batteries = batteriesQuery.data ?? emptyBatteries;
  const selectedDrone = drones.find((drone) => drone.id === selectedDroneId) ?? drones[0] ?? null;
  const activeDroneId = selectedDrone?.id ?? null;

  const selectedBatteries = useMemo(
    () => batteries.filter((battery) => battery.userDroneId === activeDroneId),
    [activeDroneId, batteries],
  );

  const saveDrone = useMutation({
    mutationFn: async ({
      droneId,
      payload,
    }: Readonly<{ droneId: string | null; payload: DronePayload }>) =>
      droneId === null ? createDrone(request, payload) : updateDrone(request, droneId, payload),
    onSuccess: async (drone) => {
      await queryClient.invalidateQueries({ queryKey: droneQueryKeys.drones, exact: true });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      setSelectedDroneId(drone.id);
      setDroneEditor({ drone: null, open: false });
    },
  });
  const saveBattery = useMutation({
    mutationFn: async ({
      batteryId,
      droneId,
      payload,
    }: Readonly<{ batteryId: string | null; droneId: string; payload: BatteryPayload }>) =>
      batteryId === null
        ? createBattery(request, droneId, payload)
        : updateBattery(request, batteryId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: droneQueryKeys.batteries, exact: true });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      setBatteryEditor({ battery: null, open: false });
    },
  });
  const archiveMutation = useMutation({
    mutationFn: async (target: ArchiveTarget) =>
      target.kind === 'drone'
        ? archiveDrone(request, target.id)
        : archiveBattery(request, target.id),
    onSuccess: async (_result, target) => {
      await queryClient.invalidateQueries({
        queryKey: target.kind === 'drone' ? droneQueryKeys.drones : droneQueryKeys.batteries,
        exact: true,
      });
      if (target.kind === 'drone') {
        await queryClient.invalidateQueries({ queryKey: droneQueryKeys.batteries, exact: true });
        setSelectedDroneId((current) => (current === target.id ? null : current));
        setBatteryEditor({ battery: null, open: false });
      }
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      setArchiveTarget(null);
      focusMainHeadingAfterDialogClose();
    },
  });

  if (!enabled) {
    return <p className="text-sm text-muted-foreground">Đang kiểm tra phiên...</p>;
  }

  return (
    <section aria-labelledby="drones-heading" className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="drones-heading">
            Drone và pin
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Quản lý drone và pin được sử dụng cho các kế hoạch bay.
          </p>
        </div>
        <button
          className={primaryButtonClassName}
          onClick={() => setDroneEditor({ drone: null, open: true })}
          type="button"
        >
          <Plus aria-hidden="true" className="size-4" />
          Thêm drone
        </button>
      </div>

      {droneEditor.open ? (
        <DroneForm
          key={droneEditor.drone?.id ?? 'new-drone'}
          drone={droneEditor.drone}
          isCatalogLoading={modelsQuery.isLoading}
          isSaving={saveDrone.isPending}
          models={modelsQuery.data ?? []}
          onClose={() => setDroneEditor({ drone: null, open: false })}
          onSave={async (droneId, payload) => {
            await saveDrone.mutateAsync({ droneId, payload });
          }}
        />
      ) : null}
      {batteryEditor.open ? (
        <BatteryForm
          key={batteryEditor.battery?.id ?? `new-battery-${activeDroneId ?? 'none'}`}
          battery={batteryEditor.battery}
          drones={drones}
          isSaving={saveBattery.isPending}
          selectedDroneId={activeDroneId}
          onClose={() => setBatteryEditor({ battery: null, open: false })}
          onSave={async (batteryId, droneId, payload) => {
            await saveBattery.mutateAsync({ batteryId, droneId, payload });
          }}
        />
      ) : null}

      {archiveTarget === null ? null : (
        <ConfirmationDialog
          actionLabel={`Lưu trữ ${archiveTarget.kind === 'drone' ? 'drone' : 'pin'}`}
          description={`Mục “${archiveTarget.name}” sẽ bị loại khỏi danh sách đang hoạt động nhưng không bị xóa vĩnh viễn.`}
          intent="caution"
          onConfirm={() => archiveMutation.mutate(archiveTarget)}
          onOpenChange={(open) => !open && setArchiveTarget(null)}
          open
          pending={archiveMutation.isPending}
          pendingLabel="Đang lưu trữ..."
          title={`Lưu trữ ${archiveTarget.name}?`}
        >
          {archiveMutation.isError ? (
            <FormError message={getDroneErrorMessage(archiveMutation.error, 'archive')} />
          ) : null}
        </ConfirmationDialog>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)] xl:grid-cols-[minmax(22rem,26rem)_minmax(0,1fr)]">
        <section aria-labelledby="drone-list-heading" className="min-w-0 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold" id="drone-list-heading">
              Danh sách drone
            </h2>
            <span className="text-sm text-muted-foreground">
              {drones.filter((drone) => !drone.archived).length} drone đang hoạt động
            </span>
          </div>
          {dronesQuery.isLoading ? <LoadingSkeleton label="Đang tải drone" /> : null}
          {dronesQuery.isError ? (
            <QueryError
              message={getDroneErrorMessage(dronesQuery.error, 'load')}
              onRetry={() => void dronesQuery.refetch()}
            />
          ) : null}
          {!dronesQuery.isLoading && !dronesQuery.isError && drones.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center">
              <ClipboardList aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
              <h3 className="mt-3 font-semibold">Chưa có drone</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Thêm drone đầu tiên để bắt đầu tạo kế hoạch bay.
              </p>
              <button
                className={cn(primaryButtonClassName, 'mt-4')}
                onClick={() => setDroneEditor({ drone: null, open: true })}
                type="button"
              >
                <Plus aria-hidden="true" className="size-4" />
                Thêm drone
              </button>
            </div>
          ) : null}
          <ul className="space-y-3">
            {drones.map((drone) => (
              <DroneCard
                batteryCount={
                  batteries.filter(
                    (battery) => battery.userDroneId === drone.id && !battery.archived,
                  ).length
                }
                drone={drone}
                key={drone.id}
                onSelect={() => setSelectedDroneId(drone.id)}
                selected={activeDroneId === drone.id}
              />
            ))}
          </ul>
        </section>

        <DroneDetail
          batteries={selectedBatteries}
          batteriesError={batteriesQuery.isError ? batteriesQuery.error : null}
          batteriesLoading={batteriesQuery.isLoading}
          drone={selectedDrone}
          onAddBattery={() => setBatteryEditor({ battery: null, open: true })}
          onArchiveBattery={(battery) =>
            setArchiveTarget({ kind: 'battery', id: battery.id, name: battery.name })
          }
          onArchiveDrone={() => {
            if (selectedDrone === null) return;
            setArchiveTarget({
              kind: 'drone',
              id: selectedDrone.id,
              name: selectedDrone.displayName,
            });
          }}
          onEditBattery={(battery) => setBatteryEditor({ battery, open: true })}
          onEditDrone={() => {
            if (selectedDrone !== null) setDroneEditor({ drone: selectedDrone, open: true });
          }}
          onRetryBatteries={() => void batteriesQuery.refetch()}
        />
      </div>
    </section>
  );
}
