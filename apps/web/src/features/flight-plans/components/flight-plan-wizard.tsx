'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  LoaderCircle,
  Minus,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { FieldPath } from 'react-hook-form';

import {
  createFlightPlan,
  flightPlanQueryKeys,
  getFlightPlan,
  replaceFlightPlanWaypoints,
  updateFlightPlan,
} from '../api/flight-plan-api';
import {
  getFlightPlanErrorMessage,
  isRouteVersionConflict,
} from '../errors/flight-plan-error-messages';
import type { FlightPlan, RouteWaypointInput, WaypointType } from '../types';
import {
  flightPlanFormSchema,
  formatDateTimeForInput,
  localDateTimeToIso,
  type FlightPlanFormValues,
} from '../validation/flight-plan-schemas';
import { getBatteries, getDrones, droneQueryKeys } from '@web/features/drones/api/drone-api';
import type { UserDrone } from '@web/features/drones/types';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { cn } from '@web/lib/utils';

const inputClassName =
  'h-10 w-full rounded-md border bg-background px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClassName =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

type WizardStep = 1 | 2 | 3;
type RoutePointValues = FlightPlanFormValues['waypoints'][number];
const submittingForms = new WeakSet<HTMLFormElement>();

function routePoint(type: WaypointType): RoutePointValues {
  return {
    altitudeMeters: 0,
    hoverSeconds: 0,
    latitude: 0,
    longitude: 0,
    speedMps: 1,
    type,
  };
}

function emptyFormValues(): FlightPlanFormValues {
  return {
    name: '',
    userDroneId: '',
    batteryId: '',
    scheduledAt: formatDateTimeForInput(new Date().toISOString()),
    reservePercent: 20,
    waypoints: [routePoint('HOME'), routePoint('WAYPOINT')],
  };
}

function valuesFromPlan(plan: FlightPlan): FlightPlanFormValues {
  return {
    name: plan.name,
    userDroneId: plan.userDroneId,
    batteryId: plan.batteryId,
    scheduledAt: formatDateTimeForInput(plan.scheduledAt),
    reservePercent: Number(plan.reservePercent),
    waypoints: plan.waypoints.map((waypoint) => ({
      altitudeMeters: Number(waypoint.altitudeMeters),
      hoverSeconds: Number(waypoint.hoverSeconds),
      latitude: waypoint.latitude,
      longitude: waypoint.longitude,
      speedMps: Number(waypoint.speedMps),
      type: waypoint.type,
    })),
  };
}

function getSpeedSpecification(
  drone: UserDrone | undefined,
): Readonly<{ maximumSpeedMps: number; source: string }> | undefined {
  if (drone === undefined) return undefined;
  if (drone.configuration.type === 'STANDARD') {
    return {
      maximumSpeedMps: Number(drone.configuration.droneModel.maxSpeedMps),
      source: 'Standard catalog model',
    };
  }

  return {
    maximumSpeedMps: drone.configuration.specs.maxSpeedMps,
    source: 'User-provided configuration',
  };
}

function FieldError({ message, id }: Readonly<{ id: string; message: string | undefined }>) {
  return message === undefined ? null : (
    <p className="text-sm text-destructive" id={id}>
      {message}
    </p>
  );
}

function FormError({ message }: Readonly<{ message: string | undefined }>) {
  return message === undefined ? null : (
    <p className="flex gap-2 text-sm text-destructive" role="alert">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

function StepIndicator({ step }: Readonly<{ step: WizardStep }>) {
  const steps: readonly Readonly<{ id: WizardStep; label: string }>[] = [
    { id: 1, label: 'Drone' },
    { id: 2, label: 'Battery and time' },
    { id: 3, label: 'Route' },
  ];

  return (
    <ol aria-label="Flight plan steps" className="grid gap-2 sm:grid-cols-3">
      {steps.map((item) => (
        <li
          className={cn(
            'border px-3 py-2 text-sm font-medium',
            item.id === step
              ? 'border-primary bg-accent text-accent-foreground'
              : 'text-muted-foreground',
          )}
          key={item.id}
        >
          {item.id}. {item.label}
        </li>
      ))}
    </ol>
  );
}

type WaypointFieldsProps = Readonly<{
  index: number;
  isSaving: boolean;
  maximumSpeedMps: number | undefined;
  pointType: WaypointType;
  onMoveDown(): void;
  onMoveUp(): void;
  onRemove(): void;
  register: ReturnType<typeof useForm<FlightPlanFormValues>>['register'];
  errors: ReturnType<typeof useForm<FlightPlanFormValues>>['formState']['errors'];
  canMoveDown: boolean;
  canMoveUp: boolean;
}>;

function WaypointFields({
  canMoveDown,
  canMoveUp,
  errors,
  index,
  isSaving,
  maximumSpeedMps,
  onMoveDown,
  onMoveUp,
  onRemove,
  pointType,
  register,
}: WaypointFieldsProps) {
  const pointErrors = errors.waypoints?.[index];
  const prefix = pointType === 'HOME' ? 'Home Point' : `Waypoint ${index}`;
  const fields: readonly Readonly<{
    id: keyof Omit<RoutePointValues, 'type'>;
    label: string;
    max?: number;
    min?: number;
    step: string;
  }>[] = [
    { id: 'latitude', label: 'Latitude', min: -90, max: 90, step: 'any' },
    { id: 'longitude', label: 'Longitude', min: -180, max: 180, step: 'any' },
    { id: 'altitudeMeters', label: 'Altitude (m)', min: 0, max: 10_000, step: '0.001' },
    { id: 'speedMps', label: 'Speed (m/s)', min: 0.001, max: maximumSpeedMps, step: '0.001' },
    { id: 'hoverSeconds', label: 'Hover (s)', min: 0, max: 86_400, step: '0.01' },
  ];

  return (
    <fieldset className="border p-4" disabled={isSaving}>
      <legend className="px-1 text-sm font-semibold">{prefix}</legend>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {pointType === 'HOME'
            ? 'The route must begin here.'
            : 'Route order is maintained automatically.'}
        </span>
        {pointType === 'WAYPOINT' ? (
          <span className="flex flex-wrap gap-2">
            <button
              aria-label={`Move waypoint ${index} up`}
              className={secondaryButtonClassName}
              disabled={!canMoveUp}
              onClick={onMoveUp}
              type="button"
            >
              Move up
            </button>
            <button
              aria-label={`Move waypoint ${index} down`}
              className={secondaryButtonClassName}
              disabled={!canMoveDown}
              onClick={onMoveDown}
              type="button"
            >
              Move down
            </button>
            <button
              aria-label={`Remove waypoint ${index}`}
              className={secondaryButtonClassName}
              onClick={onRemove}
              type="button"
            >
              <Minus aria-hidden="true" className="size-4" />
              Remove
            </button>
          </span>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((field) => {
          const path = `waypoints.${index}.${field.id}` as FieldPath<FlightPlanFormValues>;
          const error = pointErrors?.[field.id]?.message;
          const errorId = `${path}-error`;
          return (
            <div className="space-y-2" key={field.id}>
              <label className="text-sm font-medium" htmlFor={path}>
                {field.label}
              </label>
              <input
                aria-describedby={error === undefined ? undefined : errorId}
                aria-invalid={error === undefined ? undefined : true}
                className={inputClassName}
                id={path}
                max={field.max}
                min={field.min}
                step={field.step}
                type="number"
                {...register(path, { valueAsNumber: true })}
              />
              <FieldError id={errorId} message={error} />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

export function FlightPlanWizard({ planId }: Readonly<{ planId?: string }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>(1);
  const [persistedPlan, setPersistedPlan] = useState<FlightPlan | null>(null);
  const initializedPlan = useRef(false);
  const previousDroneId = useRef<string | null>(null);
  const form = useForm<FlightPlanFormValues>({
    defaultValues: emptyFormValues(),
    resolver: zodResolver(flightPlanFormSchema),
  });
  const waypoints = useFieldArray({ control: form.control, name: 'waypoints' });
  const selectedDroneId = useWatch({ control: form.control, name: 'userDroneId' });
  const detailQuery = useQuery({
    enabled: planId !== undefined,
    queryKey: flightPlanQueryKeys.detail(planId ?? 'new'),
    queryFn: () => getFlightPlan(request, planId as string),
  });
  const dronesQuery = useQuery({
    queryKey: droneQueryKeys.drones,
    queryFn: () => getDrones(request),
  });
  const batteriesQuery = useQuery({
    queryKey: droneQueryKeys.batteries,
    queryFn: () => getBatteries(request),
  });
  const drones = dronesQuery.data ?? [];
  const batteries = batteriesQuery.data ?? [];
  const selectedDrone = drones.find((drone) => drone.id === selectedDroneId);
  const selectedBatteries = batteries.filter((battery) => battery.userDroneId === selectedDroneId);
  const speedSpecification = getSpeedSpecification(selectedDrone);
  const activePlan = persistedPlan ?? detailQuery.data ?? null;

  useEffect(() => {
    if (detailQuery.data === undefined || initializedPlan.current) return;
    form.reset(valuesFromPlan(detailQuery.data));
    previousDroneId.current = detailQuery.data.userDroneId;
    setPersistedPlan(detailQuery.data);
    initializedPlan.current = true;
  }, [detailQuery.data, form]);

  useEffect(() => {
    if (previousDroneId.current === null) {
      previousDroneId.current = selectedDroneId;
      return;
    }
    if (previousDroneId.current !== selectedDroneId) {
      form.setValue('batteryId', '', { shouldDirty: true, shouldValidate: true });
      previousDroneId.current = selectedDroneId;
    }
  }, [form, selectedDroneId]);

  const saveMutation = useMutation({
    mutationFn: async (input: FlightPlanFormValues): Promise<FlightPlan> => {
      const scheduledAt = localDateTimeToIso(input.scheduledAt);
      if (scheduledAt === null) throw new Error('INVALID_SCHEDULED_AT');
      const metadata = {
        name: input.name.trim(),
        userDroneId: input.userDroneId,
        batteryId: input.batteryId,
        scheduledAt,
        reservePercent: input.reservePercent,
      };
      const plan =
        activePlan === null
          ? await createFlightPlan(request, metadata)
          : await updateFlightPlan(request, activePlan.id, {
              ...metadata,
              expectedRouteVersion: activePlan.routeVersion,
            });

      setPersistedPlan(plan);
      const route: readonly RouteWaypointInput[] = input.waypoints.map((waypoint, index) => ({
        ...waypoint,
        order: index,
        type: index === 0 ? 'HOME' : 'WAYPOINT',
      }));
      return replaceFlightPlanWaypoints(request, plan.id, {
        expectedRouteVersion: plan.routeVersion,
        waypoints: route,
      });
    },
    onSuccess: async (plan) => {
      form.clearErrors('root');
      await queryClient.invalidateQueries({ queryKey: flightPlanQueryKeys.all });
      queryClient.setQueryData(flightPlanQueryKeys.detail(plan.id), plan);
      router.replace(`/flight-plans/${plan.id}`);
    },
    onError: (error: unknown) => {
      form.setError('root', { message: getFlightPlanErrorMessage(error, 'save') });
    },
  });

  const continueFromStep = async (): Promise<void> => {
    const fields: Record<Exclude<WizardStep, 3>, readonly FieldPath<FlightPlanFormValues>[]> = {
      1: ['name', 'userDroneId'],
      2: ['batteryId', 'scheduledAt', 'reservePercent'],
    };
    if (step === 3) return;
    if (await form.trigger(fields[step])) setStep((step + 1) as WizardStep);
  };

  const submit = form.handleSubmit(async (input) => saveMutation.mutateAsync(input));

  const reloadLatest = async (): Promise<void> => {
    const result = await detailQuery.refetch();
    if (result.data !== undefined) {
      form.reset(valuesFromPlan(result.data));
      previousDroneId.current = result.data.userDroneId;
      setPersistedPlan(result.data);
      form.clearErrors('root');
    }
  };

  if (detailQuery.isLoading) {
    return (
      <div
        aria-label="Loading flight plan"
        className="h-80 animate-pulse border bg-muted"
        role="status"
      />
    );
  }
  if (detailQuery.isError) {
    return (
      <section className="mx-auto max-w-5xl border p-5" role="alert">
        <p className="flex gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
          {getFlightPlanErrorMessage(detailQuery.error, 'load')}
        </p>
        <button
          className={`${secondaryButtonClassName} mt-4`}
          onClick={() => void detailQuery.refetch()}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry
        </button>
      </section>
    );
  }

  const rootError = form.formState.errors.root?.message;
  const routeConflict = isRouteVersionConflict(saveMutation.error);
  const isSaving = saveMutation.isPending;
  const referenceError = dronesQuery.isError || batteriesQuery.isError;

  return (
    <section aria-labelledby="flight-plan-editor-heading" className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="flight-plan-editor-heading">
            {activePlan === null ? 'New flight plan' : `Edit ${activePlan.name}`}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Use local time ({Intl.DateTimeFormat().resolvedOptions().timeZone}) and save the
            complete route together.
          </p>
        </div>
        {activePlan === null ? null : (
          <p className="border px-3 py-2 text-sm text-muted-foreground">
            Current route version: {activePlan.routeVersion}
          </p>
        )}
      </div>
      <form
        className="mt-6 space-y-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const currentForm = event.currentTarget;
          if (submittingForms.has(currentForm)) return;
          submittingForms.add(currentForm);
          void submit()
            .catch(() => undefined)
            .finally(() => submittingForms.delete(currentForm));
        }}
      >
        <StepIndicator step={step} />
        {referenceError ? (
          <FormError message="Drone or battery data is unavailable. Retry the page before saving." />
        ) : null}
        {activePlan !== null && !activePlan.routeComplete ? (
          <p className="border border-warning p-3 text-sm" role="status">
            This draft has no complete route yet. Add a Home Point and at least one waypoint before
            saving.
          </p>
        ) : null}
        <FormError message={rootError} />
        {routeConflict ? (
          <div className="border border-warning p-4" role="alert">
            <p className="font-medium">A newer route version exists.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Your local edits are still shown. Reload only when you are ready to replace them with
              the latest saved version.
            </p>
            <button
              className={`${secondaryButtonClassName} mt-3`}
              disabled={isSaving}
              onClick={() => void reloadLatest()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Reload latest version
            </button>
          </div>
        ) : null}
        {step === 1 ? (
          <fieldset className="space-y-5" disabled={isSaving}>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="flight-plan-name">
                Plan name
              </label>
              <input
                aria-describedby={
                  form.formState.errors.name === undefined ? undefined : 'flight-plan-name-error'
                }
                aria-invalid={form.formState.errors.name === undefined ? undefined : true}
                className={inputClassName}
                id="flight-plan-name"
                {...form.register('name')}
              />
              <FieldError
                id="flight-plan-name-error"
                message={form.formState.errors.name?.message}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="flight-plan-drone">
                Active drone
              </label>
              <select
                aria-describedby={
                  form.formState.errors.userDroneId === undefined
                    ? undefined
                    : 'flight-plan-drone-error'
                }
                aria-invalid={form.formState.errors.userDroneId === undefined ? undefined : true}
                className={inputClassName}
                disabled={dronesQuery.isLoading || drones.length === 0}
                id="flight-plan-drone"
                {...form.register('userDroneId')}
              >
                <option value="">
                  {dronesQuery.isLoading ? 'Loading active drones...' : 'Choose an active drone'}
                </option>
                {drones.map((drone) => (
                  <option key={drone.id} value={drone.id}>
                    {drone.displayName} (
                    {drone.configuration.type === 'STANDARD'
                      ? 'Standard model'
                      : 'Custom configuration'}
                    )
                  </option>
                ))}
              </select>
              {!dronesQuery.isLoading && drones.length === 0 ? (
                <p className="text-sm text-muted-foreground" role="status">
                  No active drones are available. Add one before creating a plan.
                </p>
              ) : null}
              <FieldError
                id="flight-plan-drone-error"
                message={form.formState.errors.userDroneId?.message}
              />
            </div>
          </fieldset>
        ) : null}
        {step === 2 ? (
          <fieldset className="grid gap-5 md:grid-cols-2" disabled={isSaving}>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="flight-plan-battery">
                Battery for selected drone
              </label>
              <select
                aria-describedby={
                  form.formState.errors.batteryId === undefined
                    ? undefined
                    : 'flight-plan-battery-error'
                }
                aria-invalid={form.formState.errors.batteryId === undefined ? undefined : true}
                className={inputClassName}
                disabled={
                  selectedDrone === undefined ||
                  batteriesQuery.isLoading ||
                  selectedBatteries.length === 0
                }
                id="flight-plan-battery"
                {...form.register('batteryId')}
              >
                <option value="">
                  {selectedDrone === undefined
                    ? 'Choose a drone first'
                    : batteriesQuery.isLoading
                      ? 'Loading batteries...'
                      : 'Choose a battery'}
                </option>
                {selectedBatteries.map((battery) => (
                  <option key={battery.id} value={battery.id}>
                    {battery.name}
                  </option>
                ))}
              </select>
              {selectedDrone !== undefined &&
              !batteriesQuery.isLoading &&
              selectedBatteries.length === 0 ? (
                <p className="text-sm text-muted-foreground" role="status">
                  This drone has no active batteries.
                </p>
              ) : null}
              <FieldError
                id="flight-plan-battery-error"
                message={form.formState.errors.batteryId?.message}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="flight-plan-scheduled-at">
                Scheduled local time
              </label>
              <input
                aria-describedby={
                  form.formState.errors.scheduledAt === undefined
                    ? undefined
                    : 'flight-plan-scheduled-at-error'
                }
                aria-invalid={form.formState.errors.scheduledAt === undefined ? undefined : true}
                className={inputClassName}
                id="flight-plan-scheduled-at"
                type="datetime-local"
                {...form.register('scheduledAt')}
              />
              <p className="text-xs text-muted-foreground">
                Saved as an ISO timestamp from your local timezone.
              </p>
              <FieldError
                id="flight-plan-scheduled-at-error"
                message={form.formState.errors.scheduledAt?.message}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="flight-plan-reserve">
                Reserve percentage
              </label>
              <input
                aria-describedby={
                  form.formState.errors.reservePercent === undefined
                    ? undefined
                    : 'flight-plan-reserve-error'
                }
                aria-invalid={form.formState.errors.reservePercent === undefined ? undefined : true}
                className={inputClassName}
                id="flight-plan-reserve"
                max="100"
                min="0"
                step="0.01"
                type="number"
                {...form.register('reservePercent', { valueAsNumber: true })}
              />
              <FieldError
                id="flight-plan-reserve-error"
                message={form.formState.errors.reservePercent?.message}
              />
            </div>
          </fieldset>
        ) : null}
        {step === 3 ? (
          <fieldset className="space-y-4" disabled={isSaving}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Route points</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Enter coordinates directly. Map editing is not part of this milestone.
                </p>
                {speedSpecification === undefined ? (
                  <p className="mt-1 text-sm text-warning">
                    Choose an active drone to show its speed limit.
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Maximum speed: {speedSpecification.maximumSpeedMps} m/s. Source:{' '}
                    {speedSpecification.source}.
                  </p>
                )}
              </div>
              <button
                className={secondaryButtonClassName}
                onClick={() => waypoints.append(routePoint('WAYPOINT'))}
                type="button"
              >
                <Plus aria-hidden="true" className="size-4" />
                Add waypoint
              </button>
            </div>
            <FieldError
              id="flight-plan-waypoints-error"
              message={form.formState.errors.waypoints?.message}
            />
            {waypoints.fields.map((field, index) => (
              <WaypointFields
                canMoveDown={index > 0 && index < waypoints.fields.length - 1}
                canMoveUp={index > 1}
                errors={form.formState.errors}
                index={index}
                isSaving={isSaving}
                key={field.id}
                maximumSpeedMps={speedSpecification?.maximumSpeedMps}
                onMoveDown={() => waypoints.move(index, index + 1)}
                onMoveUp={() => waypoints.move(index, index - 1)}
                onRemove={() => waypoints.remove(index)}
                pointType={index === 0 ? 'HOME' : 'WAYPOINT'}
                register={form.register}
              />
            ))}
          </fieldset>
        ) : null}
        <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
          <button
            className={secondaryButtonClassName}
            disabled={step === 1 || isSaving}
            onClick={() => setStep((step - 1) as WizardStep)}
            type="button"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back
          </button>
          {step < 3 ? (
            <button
              className={primaryButtonClassName}
              disabled={isSaving || referenceError}
              onClick={() => void continueFromStep()}
              type="button"
            >
              Continue
              <ArrowRight aria-hidden="true" className="size-4" />
            </button>
          ) : (
            <button
              className={primaryButtonClassName}
              disabled={isSaving || referenceError}
              type="submit"
            >
              {isSaving ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {isSaving
                ? 'Saving route...'
                : activePlan === null
                  ? 'Create flight plan'
                  : 'Save flight plan'}
            </button>
          )}
        </div>
        {persistedPlan !== null && !persistedPlan.routeComplete && saveMutation.isError ? (
          <p className="text-sm text-warning" role="status">
            A draft was created, but its route was not saved. Correct the route and retry; a
            duplicate plan will not be created.
          </p>
        ) : null}
      </form>
    </section>
  );
}
