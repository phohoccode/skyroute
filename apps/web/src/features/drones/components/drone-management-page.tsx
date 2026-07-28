'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  BatteryCharging,
  CircleAlert,
  ClipboardList,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  X,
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
import { ValidationSummary } from '@web/components/shared/accessibility';

type DroneEditor = Readonly<{ drone: UserDrone | null; open: boolean }>;
type BatteryEditor = Readonly<{ battery: Battery | null; open: boolean }>;
type ArchiveTarget =
  | Readonly<{ id: string; kind: 'drone'; name: string }>
  | Readonly<{ id: string; kind: 'battery'; name: string }>;

const inputClassName =
  'motion-control h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClassName =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const emptyDrones: readonly UserDrone[] = [];
const emptyBatteries: readonly Battery[] = [];
const submittingForms = new WeakSet<HTMLFormElement>();

function formatNumber(value: number | string, unit: string): string {
  return `${value} ${unit}`;
}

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
  return message === undefined ? null : (
    <p className="motion-feedback-enter text-sm text-destructive" id={id}>
      {message}
    </p>
  );
}

function FormError({ message }: Readonly<{ message: string | null }>) {
  return message === null ? null : (
    <p className="motion-feedback-enter flex gap-2 text-sm text-destructive" role="alert">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

function collectValidationMessages(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Readonly<Record<string, unknown>>;
  if (typeof record.message === 'string') return [record.message];
  return Object.values(record).flatMap(collectValidationMessages);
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

  return (
    <section aria-labelledby="drone-editor-heading" className="border-b pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="drone-editor-heading">
            {drone === null ? 'Thêm drone' : `Chỉnh sửa ${drone.displayName}`}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Chọn mẫu đang hoạt động trong danh mục hoặc tự cung cấp đầy đủ cấu hình.
          </p>
        </div>
        <button
          aria-label="Đóng trình chỉnh sửa drone"
          className={secondaryButtonClassName}
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
          Đóng
        </button>
      </div>
      <form className="mt-5 space-y-5" noValidate onSubmit={onSubmit}>
        {form.formState.isSubmitted ? (
          <ValidationSummary
            errors={[...new Set(collectValidationMessages(form.formState.errors))]}
            summaryRef={validationSummaryRef}
          />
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
                aria-invalid={form.formState.errors.displayName === undefined ? undefined : true}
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
                    Không có mẫu drone đang hoạt động. Hãy dùng cấu hình tùy chỉnh hoặc thử lại sau.
                  </p>
                ) : null}
                <FieldError id="drone-model-error" message={modelError} />
                {models.length > 0 ? (
                  <ModelSpecifications model={models.find((item) => item.id === selectedModelId)} />
                ) : null}
              </div>
            ) : (
              <CustomSpecificationsFields form={form} />
            )}
          </div>
        </fieldset>
        <FormError message={submitError} />
        <div className="flex flex-wrap gap-3">
          <button className={primaryButtonClassName} disabled={isSaving} type="submit">
            {isSaving ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Plus aria-hidden="true" className="size-4" />
            )}
            {isSaving ? 'Đang lưu...' : drone === null ? 'Thêm drone' : 'Lưu drone'}
          </button>
          <button
            className={secondaryButtonClassName}
            disabled={isSaving}
            onClick={onClose}
            type="button"
          >
            Hủy
          </button>
        </div>
      </form>
    </section>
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
        <dd>{formatNumber(model.weightKg, 'kg')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Tốc độ hành trình</dt>
        <dd>{formatNumber(model.cruiseSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Tốc độ tối đa</dt>
        <dd>{formatNumber(model.maxSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Thời gian bay</dt>
        <dd>{formatNumber(model.nominalFlightMinutes, 'min')}</dd>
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
    { id: 'nominalFlightMinutes', label: 'Thời gian bay danh định', unit: 'minutes' },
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

  return (
    <section aria-labelledby="battery-editor-heading" className="border-b pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="battery-editor-heading">
            {battery === null ? 'Thêm pin' : `Chỉnh sửa ${battery.name}`}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sức khỏe pin mặc định là 100%. Giá trị hiệu dụng chỉ dựa trên cấu hình drone đã chọn.
          </p>
        </div>
        <button
          aria-label="Đóng trình chỉnh sửa pin"
          className={secondaryButtonClassName}
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
          Đóng
        </button>
      </div>
      <form className="mt-5 space-y-5" noValidate onSubmit={onSubmit}>
        {form.formState.isSubmitted ? (
          <ValidationSummary
            errors={[...new Set(collectValidationMessages(form.formState.errors))]}
            summaryRef={validationSummaryRef}
          />
        ) : null}
        <fieldset disabled={isSaving}>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium" htmlFor="battery-drone">
                Drone đang hoạt động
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
                <p className="text-sm text-muted-foreground">Pin vẫn được gán cho drone ban đầu.</p>
              ) : null}
              <FieldError id="battery-drone-error" message={fieldError('userDroneId')} />
            </div>
            <BatteryInput form={form} id="name" label="Tên pin" type="text" />
            <BatteryInput
              form={form}
              id="capacityMilliampHours"
              label="Dung lượng danh định (mAh)"
              type="number"
            />
            <BatteryInput form={form} id="healthPercent" label="Sức khỏe pin (%)" type="number" />
            <BatteryInput
              form={form}
              id="cycleCount"
              label="Số chu kỳ (không bắt buộc)"
              type="number"
            />
          </div>
        </fieldset>
        <FormError message={submitError} />
        <div className="flex flex-wrap gap-3">
          <button className={primaryButtonClassName} disabled={isSaving} type="submit">
            {isSaving ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <BatteryCharging aria-hidden="true" className="size-4" />
            )}
            {isSaving ? 'Đang lưu...' : battery === null ? 'Thêm pin' : 'Lưu pin'}
          </button>
          <button
            className={secondaryButtonClassName}
            disabled={isSaving}
            onClick={onClose}
            type="button"
          >
            Hủy
          </button>
        </div>
      </form>
    </section>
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
  onArchive,
  onEdit,
  onSelect,
  selected,
}: Readonly<{
  batteryCount: number;
  drone: UserDrone;
  onArchive(): void;
  onEdit(): void;
  onSelect(): void;
  selected: boolean;
}>) {
  const configuration = drone.configuration;
  const source =
    configuration.type === 'STANDARD'
      ? `${configuration.droneModel.manufacturer} ${configuration.droneModel.modelName} v${configuration.droneModel.version}`
      : configuration.label;

  return (
    <article className={cn('rounded-md border bg-card p-4', selected && 'ring-2 ring-ring')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{drone.displayName}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{source}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {batteryCount} active {batteryCount === 1 ? 'battery' : 'batteries'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={secondaryButtonClassName} onClick={onSelect} type="button">
            <BatteryCharging aria-hidden="true" className="size-4" />
            Pin
          </button>
          <button
            aria-label={`Chỉnh sửa ${drone.displayName}`}
            className={secondaryButtonClassName}
            onClick={onEdit}
            title="Chỉnh sửa drone"
            type="button"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Chỉnh sửa
          </button>
          <button
            aria-label={`Lưu trữ ${drone.displayName}`}
            className={secondaryButtonClassName}
            onClick={onArchive}
            title="Lưu trữ drone"
            type="button"
          >
            <Archive aria-hidden="true" className="size-4" />
            Lưu trữ
          </button>
        </div>
      </div>
      {configuration.type === 'STANDARD' ? (
        <ModelSpecifications model={configuration.droneModel} />
      ) : (
        <CustomDroneSpecifications specs={configuration.specs} />
      )}
    </article>
  );
}

function CustomDroneSpecifications({
  specs,
}: Readonly<{
  specs: UserDrone['configuration'] extends infer Configuration
    ? Configuration extends Readonly<{ specs: infer Specifications }>
      ? Specifications
      : never
    : never;
}>) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-muted p-3 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Cấu hình</dt>
        <dd>Cấu hình do bạn cung cấp</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Khối lượng</dt>
        <dd>{formatNumber(specs.weightKg, 'kg')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Tốc độ hành trình</dt>
        <dd>{formatNumber(specs.cruiseSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Tốc độ tối đa</dt>
        <dd>{formatNumber(specs.maxSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Gió tối đa</dt>
        <dd>{formatNumber(specs.maxWindSpeedMps, 'm/s')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Thời gian bay</dt>
        <dd>{formatNumber(specs.nominalFlightMinutes, 'min')}</dd>
      </div>
    </dl>
  );
}

function BatteryCard({
  battery,
  onArchive,
  onEdit,
}: Readonly<{ battery: Battery; onArchive(): void; onEdit(): void }>) {
  const specs = battery.effectiveSpecifications;

  return (
    <article className="rounded-md border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{battery.name}</h3>
          <p className="mt-1 text-sm text-muted-foreground">Sức khỏe: {specs.healthPercent}%</p>
        </div>
        <div className="flex gap-2">
          <button
            aria-label={`Chỉnh sửa ${battery.name}`}
            className={secondaryButtonClassName}
            onClick={onEdit}
            title="Chỉnh sửa pin"
            type="button"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Chỉnh sửa
          </button>
          <button
            aria-label={`Lưu trữ ${battery.name}`}
            className={secondaryButtonClassName}
            onClick={onArchive}
            title="Lưu trữ pin"
            type="button"
          >
            <Archive aria-hidden="true" className="size-4" />
            Lưu trữ
          </button>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-muted p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Dung lượng hiệu dụng</dt>
          <dd>
            {specs.capacity.effectiveMilliampHours} {specs.capacity.unit}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Thời gian bay hiệu dụng</dt>
          <dd>
            {specs.flightTimeBasis.effectiveMinutes} {specs.flightTimeBasis.unit}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Nguồn</dt>
          <dd>
            {specs.flightTimeBasis.source}: {specs.flightTimeBasis.sourceLabel}
          </dd>
        </div>
        {battery.cycleCount === null ? null : (
          <div>
            <dt className="text-muted-foreground">Số chu kỳ</dt>
            <dd>{battery.cycleCount}</dd>
          </div>
        )}
      </dl>
    </article>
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
  const selectedDrone = drones.find((drone) => drone.id === selectedDroneId) ?? null;
  const activeDroneId = selectedDrone?.id ?? null;

  const activeBatteries = useMemo(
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
    },
  });

  if (!enabled) {
    return <p className="text-sm text-muted-foreground">Đang kiểm tra phiên...</p>;
  }

  return (
    <section aria-labelledby="drones-heading" className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-primary">Đội drone</p>
          <h1 className="mt-2 text-2xl font-semibold" id="drones-heading">
            Drone và pin
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Quản lý drone và pin dùng cho các kế hoạch bay.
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
        <section
          aria-labelledby="archive-confirmation-heading"
          className="motion-state-enter rounded-md border border-warning/50 bg-card p-4"
          role="alertdialog"
        >
          <h2 className="font-semibold" id="archive-confirmation-heading">
            Lưu trữ {archiveTarget.kind}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Lưu trữ {archiveTarget.name}? Mục này sẽ bị loại khỏi danh sách đang hoạt động nhưng
            không bị xóa vĩnh viễn.
          </p>
          {archiveMutation.isError ? (
            <FormError message={getDroneErrorMessage(archiveMutation.error, 'archive')} />
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className={primaryButtonClassName}
              disabled={archiveMutation.isPending}
              onClick={() => archiveMutation.mutate(archiveTarget)}
              type="button"
            >
              {archiveMutation.isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Archive aria-hidden="true" className="size-4" />
              )}
              {archiveMutation.isPending
                ? 'Đang lưu trữ...'
                : `Lưu trữ ${archiveTarget.kind === 'drone' ? 'drone' : 'pin'}`}
            </button>
            <button
              className={secondaryButtonClassName}
              disabled={archiveMutation.isPending}
              onClick={() => setArchiveTarget(null)}
              type="button"
            >
              Hủy
            </button>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
        <section aria-labelledby="drone-list-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold" id="drone-list-heading">
              Drone của bạn
            </h2>
            <span className="text-sm text-muted-foreground">{drones.length} active</span>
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
              <h3 className="mt-3 font-semibold">Chưa có drone đang hoạt động</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Thêm mẫu tiêu chuẩn hoặc cấu hình do bạn cung cấp để bắt đầu.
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
          {drones.map((drone) => (
            <DroneCard
              batteryCount={batteries.filter((battery) => battery.userDroneId === drone.id).length}
              drone={drone}
              key={drone.id}
              onArchive={() =>
                setArchiveTarget({ kind: 'drone', id: drone.id, name: drone.displayName })
              }
              onEdit={() => setDroneEditor({ drone, open: true })}
              onSelect={() => setSelectedDroneId(drone.id)}
              selected={selectedDroneId === drone.id}
            />
          ))}
        </section>

        <section aria-labelledby="battery-list-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold" id="battery-list-heading">
                Pin
              </h2>
              <p className="text-sm text-muted-foreground">
                {selectedDrone === null
                  ? 'Chọn drone để xem pin được gán.'
                  : selectedDrone.displayName}
              </p>
            </div>
            <button
              className={secondaryButtonClassName}
              disabled={selectedDrone === null}
              onClick={() => setBatteryEditor({ battery: null, open: true })}
              type="button"
            >
              <Plus aria-hidden="true" className="size-4" />
              Thêm pin
            </button>
          </div>
          {batteriesQuery.isLoading ? <LoadingSkeleton label="Đang tải pin" /> : null}
          {batteriesQuery.isError ? (
            <QueryError
              message={getDroneErrorMessage(batteriesQuery.error, 'load')}
              onRetry={() => void batteriesQuery.refetch()}
            />
          ) : null}
          {!batteriesQuery.isLoading &&
          !batteriesQuery.isError &&
          selectedDrone !== null &&
          activeBatteries.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center">
              <BatteryCharging
                aria-hidden="true"
                className="mx-auto size-6 text-muted-foreground"
              />
              <h3 className="mt-3 font-semibold">Chưa có pin đang hoạt động</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Thêm pin cho {selectedDrone.displayName}.
              </p>
            </div>
          ) : null}
          {activeBatteries.map((battery) => (
            <BatteryCard
              battery={battery}
              key={battery.id}
              onArchive={() =>
                setArchiveTarget({ kind: 'battery', id: battery.id, name: battery.name })
              }
              onEdit={() => setBatteryEditor({ battery, open: true })}
            />
          ))}
        </section>
      </div>
    </section>
  );
}
