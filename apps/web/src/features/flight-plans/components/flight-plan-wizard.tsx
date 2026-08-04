'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { FieldErrors, FieldPath } from 'react-hook-form';

import {
  createFlightPlan,
  flightPlanQueryKeys,
  getFlightPlan,
  getRouteCalculation,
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
  FLIGHT_PLAN_RESERVE_PERCENT,
  formatDateTimeForInput,
  localDateTimeToIso,
  type FlightPlanFormValues,
} from '../validation/flight-plan-schemas';
import { RouteEditor, type AnalysisInputSection, type SavedAnalysisTarget } from './route-editor';
import { getBatteries, getDrones, droneQueryKeys } from '@web/features/drones/api/drone-api';
import type { UserDrone } from '@web/features/drones/types';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { cn } from '@web/lib/utils';
import { getUiTimeZone } from '@web/lib/date-time';
import {
  FieldErrorMessage,
  FormErrorSummary,
  FormLevelError,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

type WizardStep = 1 | 2 | 3;
type RoutePointValues = FlightPlanFormValues['waypoints'][number];
export type FlightPlanRouteFocus = Readonly<{
  segmentIndex?: number;
  timelineKey?: string;
  waypointOrder?: number;
}>;
type FlightPlanWizardProps =
  | Readonly<{ mode: 'create' }>
  | Readonly<{ focus?: FlightPlanRouteFocus; mode: 'edit'; planId: string }>;
const submittingForms = new WeakSet<HTMLFormElement>();
let nextRouteClientId = 0;

function routePoint(type: WaypointType, longitude: number, latitude: number): RoutePointValues {
  nextRouteClientId += 1;
  return {
    altitudeMeters: 0,
    clientId: `route-point-${nextRouteClientId}`,
    hoverSeconds: 0,
    latitude,
    longitude,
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
    reservePercent: FLIGHT_PLAN_RESERVE_PERCENT.default,
    waypoints: [],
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
      ...routePoint(waypoint.type, waypoint.longitude, waypoint.latitude),
      altitudeMeters: Number(waypoint.altitudeMeters),
      hoverSeconds: Number(waypoint.hoverSeconds),
      speedMps: Number(waypoint.speedMps),
    })),
  };
}

function getSpeedSpecification(
  drone: UserDrone | undefined,
): Readonly<{ maximumSpeedMps: number }> | undefined {
  if (drone === undefined) return undefined;
  if (drone.configuration.type === 'STANDARD') {
    return {
      maximumSpeedMps: Number(drone.configuration.droneModel.maxSpeedMps),
    };
  }

  return {
    maximumSpeedMps: drone.configuration.specs.maxSpeedMps,
  };
}

function FieldError({ message, id }: Readonly<{ id: string; message: string | undefined }>) {
  return <FieldErrorMessage id={id} message={message} />;
}

function FormError({ message }: Readonly<{ message: string | undefined }>) {
  return message === undefined ? null : <FormLevelError>{message}</FormLevelError>;
}

const wizardFieldPresentation: Readonly<
  Record<string, Readonly<{ itemLabel: string; targetId: string }>>
> = {
  batteryId: { itemLabel: 'Pin', targetId: 'flight-plan-battery' },
  name: { itemLabel: 'Tên kế hoạch', targetId: 'flight-plan-name' },
  reservePercent: { itemLabel: 'Tỷ lệ dự phòng', targetId: 'flight-plan-reserve' },
  scheduledAt: { itemLabel: 'Thời gian dự kiến', targetId: 'flight-plan-scheduled-at' },
  userDroneId: { itemLabel: 'Drone', targetId: 'flight-plan-drone' },
  waypoints: { itemLabel: 'Lộ trình', targetId: 'flight-plan-route-editor' },
};

const waypointFieldLabels: Readonly<Record<string, string>> = {
  altitudeMeters: 'Độ cao',
  clientId: 'Điểm hành trình',
  hoverSeconds: 'Thời gian bay treo',
  latitude: 'Vĩ độ',
  longitude: 'Kinh độ',
  speedMps: 'Tốc độ',
  type: 'Loại điểm',
};

function wizardIssue(path: string, message: string): FormValidationIssue {
  const direct = wizardFieldPresentation[path];
  if (direct !== undefined) return { id: `wizard-${path}`, message, ...direct };

  const waypointMatch = /^waypoints\.(\d+)\.([A-Za-z]+)$/.exec(path);
  if (waypointMatch !== null) {
    const index = Number(waypointMatch[1]);
    const field = waypointMatch[2] ?? '';
    return {
      id: `wizard-${path}`,
      itemLabel: `Điểm ${index + 1} - ${waypointFieldLabels[field] ?? 'Dữ liệu điểm'}`,
      message,
      targetId: path,
    };
  }

  return {
    id: `wizard-${path || 'form'}`,
    itemLabel: 'Kế hoạch bay',
    message,
    targetId: 'flight-plan-route-editor',
  };
}

function collectWizardIssues(value: unknown, path = ''): FormValidationIssue[] {
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Readonly<Record<string, unknown>>;
  if (typeof record.message === 'string') return [wizardIssue(path, record.message)];

  return Object.entries(record).flatMap(([key, child]) => {
    if (key === 'ref' || key === 'type' || key === 'types') return [];
    return collectWizardIssues(child, path.length === 0 ? key : `${path}.${key}`);
  });
}

function StepIndicator({ step }: Readonly<{ step: WizardStep }>) {
  const steps: readonly Readonly<{ id: WizardStep; label: string }>[] = [
    { id: 1, label: 'Drone' },
    { id: 2, label: 'Pin và thời gian' },
    { id: 3, label: 'Lộ trình' },
  ];

  return (
    <ol aria-label="Các bước lập kế hoạch bay" className="grid gap-2 sm:grid-cols-3">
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

export function FlightPlanWizard(props: FlightPlanWizardProps) {
  const isCreateMode = props.mode === 'create';
  const planId = isCreateMode ? undefined : props.planId;
  const routeFocus = props.mode === 'edit' ? props.focus : undefined;
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>(1);
  const [persistedPlan, setPersistedPlan] = useState<FlightPlan | null>(null);
  const [waypointPanelOpen, setWaypointPanelOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [saveConfirmation, setSaveConfirmation] = useState(false);
  const [validationErrors, setValidationErrors] = useState<readonly FormValidationIssue[]>([]);
  const [confirmation, setConfirmation] = useState<'exit' | 'reload' | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [reloadingLatest, setReloadingLatest] = useState(false);
  const initializedPlan = useRef(false);
  const appliedFocus = useRef(false);
  const rootErrorRef = useRef<HTMLDivElement | null>(null);
  const conflictRef = useRef<HTMLDivElement | null>(null);
  const validationSummaryRef = useRef<HTMLDivElement | null>(null);
  const form = useForm<FlightPlanFormValues>({
    defaultValues: emptyFormValues(),
    mode: 'onChange',
    resolver: zodResolver(flightPlanFormSchema),
  });
  const waypoints = useFieldArray({ control: form.control, name: 'waypoints' });
  const droneField = form.register('userDroneId');
  const selectedDroneId = useWatch({ control: form.control, name: 'userDroneId' });
  const selectedBatteryId = useWatch({ control: form.control, name: 'batteryId' });
  const selectedReservePercent = useWatch({ control: form.control, name: 'reservePercent' });
  const selectedRouteWaypoints = useWatch({ control: form.control, name: 'waypoints' });
  const detailQuery = useQuery({
    enabled: !isCreateMode,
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
  const selectedBattery = batteries.find((battery) => battery.id === selectedBatteryId);
  const selectedBatteries = batteries.filter((battery) => battery.userDroneId === selectedDroneId);
  const batteryReferenceError =
    !batteriesQuery.isSuccess || selectedBatteryId === ''
      ? undefined
      : selectedBattery === undefined
        ? 'Pin đã chọn không còn hoạt động hoặc không khả dụng. Hãy chọn pin đang hoạt động khác.'
        : selectedBattery.userDroneId !== selectedDroneId
          ? 'Pin đã chọn không thuộc drone này. Hãy chọn pin của drone đã chọn.'
          : undefined;
  const speedSpecification = getSpeedSpecification(selectedDrone);
  const activePlan = persistedPlan ?? detailQuery.data ?? null;
  const calculationPlan = activePlan?.routeComplete ? activePlan : null;
  const calculationQuery = useQuery({
    enabled: calculationPlan !== null,
    queryKey: flightPlanQueryKeys.routeCalculation(
      calculationPlan?.id ?? 'new',
      calculationPlan?.routeVersion ?? 0,
    ),
    queryFn: () => {
      if (calculationPlan === null) {
        throw new Error('Cần lưu lộ trình trước khi tính toán');
      }
      return getRouteCalculation(request, calculationPlan.id);
    },
  });
  const isDirty = form.formState.isDirty;

  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const maximumSpeedMps = speedSpecification?.maximumSpeedMps;
    if (maximumSpeedMps === undefined) return;

    selectedRouteWaypoints.forEach((waypoint, index) => {
      const path = `waypoints.${index}.speedMps` as FieldPath<FlightPlanFormValues>;
      const message = `Tốc độ không được vượt quá ${maximumSpeedMps} m/s.`;
      if (waypoint.speedMps > maximumSpeedMps) {
        form.setError(path, { message });
      } else if (form.getFieldState(path).error?.message === message) {
        form.clearErrors(path);
      }
    });
  }, [form, selectedRouteWaypoints, speedSpecification?.maximumSpeedMps]);

  useEffect(() => {
    if (!batteriesQuery.isSuccess) return;
    if (batteryReferenceError !== undefined) {
      form.setError('batteryId', { message: batteryReferenceError, type: 'battery-reference' });
      return;
    }
    if (form.getFieldState('batteryId').error?.type === 'battery-reference') {
      form.clearErrors('batteryId');
    }
  }, [batteriesQuery.isSuccess, batteryReferenceError, form]);

  useEffect(() => {
    if (detailQuery.data === undefined || initializedPlan.current) return;
    form.reset(valuesFromPlan(detailQuery.data));
    setPersistedPlan(detailQuery.data);
    initializedPlan.current = true;
  }, [detailQuery.data, form]);

  useEffect(() => {
    if (isCreateMode || routeFocus === undefined || appliedFocus.current || activePlan === null) {
      return;
    }
    const order =
      routeFocus.waypointOrder ??
      (routeFocus.segmentIndex === undefined ? undefined : routeFocus.segmentIndex + 1);
    const point =
      order === undefined
        ? undefined
        : form.getValues('waypoints').find((_waypoint, index) => index === order);
    setStep(3);
    setWaypointPanelOpen(point !== undefined);
    setAnalysisOpen(routeFocus.timelineKey !== undefined);
    setSelectedClientId(point?.clientId ?? null);
    appliedFocus.current = true;
  }, [activePlan, form, isCreateMode, routeFocus]);

  const handleDroneChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    if (event.target.value !== form.getValues('userDroneId')) {
      form.setValue('batteryId', '', { shouldDirty: true, shouldValidate: true });
    }
    droneField.onChange(event);
  };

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
      let plan: FlightPlan;
      if (activePlan === null) {
        if (!isCreateMode) {
          throw new Error('Cần tải kế hoạch bay trước khi cập nhật.');
        }
        plan = await createFlightPlan(request, metadata);
      } else {
        plan = await updateFlightPlan(request, activePlan.id, {
          ...metadata,
          expectedRouteVersion: activePlan.routeVersion,
        });
      }

      setPersistedPlan(plan);
      const route: readonly RouteWaypointInput[] = input.waypoints.map((waypoint, index) => ({
        altitudeMeters: waypoint.altitudeMeters,
        hoverSeconds: waypoint.hoverSeconds,
        latitude: waypoint.latitude,
        longitude: waypoint.longitude,
        order: index,
        speedMps: waypoint.speedMps,
        type: index === 0 ? 'HOME' : 'WAYPOINT',
      }));
      return replaceFlightPlanWaypoints(request, plan.id, {
        expectedRouteVersion: plan.routeVersion,
        waypoints: route,
      });
    },
    onSuccess: async (plan, input) => {
      const selectedIndex = input.waypoints.findIndex(
        (waypoint) => waypoint.clientId === selectedClientId,
      );
      const canonicalValues = valuesFromPlan(plan);
      form.clearErrors('root');
      form.reset(canonicalValues);
      setPersistedPlan(plan);
      setSelectedClientId(canonicalValues.waypoints[selectedIndex]?.clientId ?? null);
      setSaveConfirmation(true);
      await queryClient.invalidateQueries({ queryKey: flightPlanQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      queryClient.setQueryData(flightPlanQueryKeys.detail(plan.id), plan);
      if (isCreateMode) router.replace(`/flight-plans/${plan.id}`);
    },
    onError: (error: unknown) => {
      form.setError('root', { message: getFlightPlanErrorMessage(error, 'save') });
    },
  });

  const routeConflict = isRouteVersionConflict(saveMutation.error);

  useEffect(() => {
    if (!saveMutation.isError || routeConflict) return;
    rootErrorRef.current?.focus({ preventScroll: true });
  }, [routeConflict, saveMutation.isError]);

  useEffect(() => {
    if (!routeConflict) return;
    conflictRef.current?.focus({ preventScroll: true });
  }, [routeConflict]);

  const continueFromStep = async (): Promise<void> => {
    const fields: Record<Exclude<WizardStep, 3>, readonly FieldPath<FlightPlanFormValues>[]> = {
      1: ['name', 'userDroneId'],
      2: ['batteryId', 'scheduledAt', 'reservePercent'],
    };
    if (step === 3) return;
    if (step === 2 && batteryReferenceError !== undefined) {
      form.setError('batteryId', { message: batteryReferenceError, type: 'battery-reference' });
      setValidationErrors([wizardIssue('batteryId', batteryReferenceError)]);
      requestAnimationFrame(() => form.setFocus('batteryId'));
      return;
    }
    const valid = await form.trigger(fields[step], { shouldFocus: true });
    if (valid) {
      setValidationErrors([]);
      setStep((step + 1) as WizardStep);
      return;
    }
    setValidationErrors(
      fields[step].flatMap((field) => {
        const message = form.getFieldState(field).error?.message;
        return message === undefined ? [] : [wizardIssue(field, message)];
      }),
    );
  };

  const handleInvalidFinalSave = (errors: FieldErrors<FlightPlanFormValues>): void => {
    const metadataError = errors.name ?? errors.userDroneId;
    const scheduleError = errors.batteryId ?? errors.scheduledAt ?? errors.reservePercent;
    const nextStep: WizardStep =
      metadataError === undefined ? (scheduleError === undefined ? 3 : 2) : 1;
    setValidationErrors(collectWizardIssues(errors));
    setStep(nextStep);
    requestAnimationFrame(() => {
      const firstFieldId =
        nextStep === 1
          ? errors.name === undefined
            ? 'flight-plan-drone'
            : 'flight-plan-name'
          : nextStep === 2
            ? errors.batteryId !== undefined
              ? 'flight-plan-battery'
              : errors.scheduledAt !== undefined
                ? 'flight-plan-scheduled-at'
                : 'flight-plan-reserve'
            : undefined;
      const firstField =
        firstFieldId === undefined
          ? document.querySelector<HTMLElement>('[aria-invalid="true"]')
          : document.getElementById(firstFieldId);
      firstField?.focus({ preventScroll: false });
    });
  };

  const saveFinalRoute = async (input: FlightPlanFormValues): Promise<FlightPlan | null> => {
    if (batteryReferenceError !== undefined) {
      form.setError('batteryId', { message: batteryReferenceError, type: 'battery-reference' });
      setStep(2);
      return null;
    }
    const maximumSpeedMps = speedSpecification?.maximumSpeedMps;
    const invalidSpeedIndex =
      maximumSpeedMps === undefined
        ? -1
        : input.waypoints.findIndex((waypoint) => waypoint.speedMps > maximumSpeedMps);
    if (invalidSpeedIndex >= 0 && maximumSpeedMps !== undefined) {
      form.setError(`waypoints.${invalidSpeedIndex}.speedMps`, {
        message: `Tốc độ không được vượt quá ${maximumSpeedMps} m/s.`,
      });
      setStep(3);
      return null;
    }
    return saveMutation.mutateAsync(input);
  };

  const saveForAnalysis = async (): Promise<SavedAnalysisTarget | null> => {
    const valid = await form.trigger(undefined, { shouldFocus: false });
    if (!valid) {
      handleInvalidFinalSave(form.formState.errors);
      return null;
    }
    const saved = await saveFinalRoute(form.getValues());
    return saved === null ? null : { flightPlanId: saved.id, routeVersion: saved.routeVersion };
  };

  const editAnalysisInput = (section: AnalysisInputSection): void => {
    const nextStep: WizardStep = section === 'route' ? 3 : 2;
    setStep(nextStep);
    if (section === 'route') setWaypointPanelOpen(true);
    requestAnimationFrame(() => {
      const targetId =
        section === 'battery'
          ? 'flight-plan-battery'
          : section === 'time'
            ? 'flight-plan-scheduled-at'
            : 'flight-plan-route-editor';
      document.getElementById(targetId)?.focus({ preventScroll: false });
    });
  };

  const createFlightPlanFromFinalAction = async (input: FlightPlanFormValues): Promise<void> => {
    if (!isCreateMode || step !== 3 || activePlan !== null) return;
    await saveFinalRoute(input);
  };

  const updateFlightPlanFromFinalAction = async (input: FlightPlanFormValues): Promise<void> => {
    if (step !== 3 || activePlan === null) return;
    await saveFinalRoute(input);
  };

  const handleFinalSaveSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = activePlan === null ? 'create-flight-plan' : 'save-flight-plan';
    const isExplicitFinalAction = submitter?.name === 'intent' && submitter.value === intent;
    if (step !== 3 || !isExplicitFinalAction) return;

    const currentForm = event.currentTarget;
    if (submittingForms.has(currentForm)) return;
    submittingForms.add(currentForm);
    const submitFinalAction = form.handleSubmit(
      activePlan === null ? createFlightPlanFromFinalAction : updateFlightPlanFromFinalAction,
      handleInvalidFinalSave,
    );
    void submitFinalAction()
      .catch(() => undefined)
      .finally(() => submittingForms.delete(currentForm));
  };

  const performReloadLatest = async (fromConfirmation: boolean): Promise<void> => {
    if (activePlan === null) return;
    setReloadingLatest(true);
    setConfirmationError(null);
    try {
      const latestPlan = await getFlightPlan(request, activePlan.id);
      const selectedPoint = form
        .getValues('waypoints')
        .find((waypoint) => waypoint.clientId === selectedClientId);
      const latestValues = valuesFromPlan(latestPlan);
      const matchingPoint = latestValues.waypoints.find(
        (waypoint) =>
          selectedPoint !== undefined &&
          waypoint.latitude === selectedPoint.latitude &&
          waypoint.longitude === selectedPoint.longitude &&
          waypoint.type === selectedPoint.type,
      );
      form.reset(latestValues);
      setPersistedPlan(latestPlan);
      setSelectedClientId(matchingPoint?.clientId ?? null);
      setSaveConfirmation(false);
      form.clearErrors('root');
      queryClient.setQueryData(flightPlanQueryKeys.detail(latestPlan.id), latestPlan);
      setConfirmation(null);
    } catch (error: unknown) {
      const message = getFlightPlanErrorMessage(error, 'load');
      if (fromConfirmation) setConfirmationError(message);
      else form.setError('root', { message });
    } finally {
      setReloadingLatest(false);
    }
  };

  const reloadLatest = (): void => {
    if (isDirty) {
      setConfirmationError(null);
      setConfirmation('reload');
      return;
    }
    void performReloadLatest(false);
  };

  const setAnalysisDrawerOpen = (open: boolean): void => {
    setAnalysisOpen(open);
  };

  const retryRouteSave = (): void => {
    if (saveMutation.isPending || activePlan === null) return;
    void form
      .handleSubmit(updateFlightPlanFromFinalAction)()
      .catch(() => undefined);
  };

  const exitPlanner = (): void => {
    if (isDirty) {
      setConfirmationError(null);
      setConfirmation('exit');
      return;
    }
    router.push('/flight-plans');
  };

  if (detailQuery.isLoading) {
    return (
      <div
        aria-label="Đang tải kế hoạch bay"
        className="h-80 animate-pulse border bg-muted"
        role="status"
      />
    );
  }
  if (detailQuery.isError) {
    return (
      <QueryErrorState
        error={detailQuery.error}
        onRetry={() => void detailQuery.refetch()}
        resourceName="kế hoạch bay"
      />
    );
  }

  const rootError = form.formState.errors.root?.message;
  const isSaving = saveMutation.isPending;
  const referenceError = dronesQuery.isError || batteriesQuery.isError;
  const calculationError = calculationQuery.isError
    ? getFlightPlanErrorMessage(calculationQuery.error, 'calculate')
    : undefined;
  const isCalculationOutdated = activePlan !== null && activePlan.routeComplete && isDirty;

  return (
    <FormProvider {...form}>
      <section
        aria-labelledby="flight-plan-editor-heading"
        className={cn('mx-auto w-full', step === 3 ? 'max-w-none' : 'max-w-6xl')}
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div>
            <h1 className="text-2xl font-semibold" id="flight-plan-editor-heading">
              {activePlan === null ? 'Kế hoạch bay mới' : `Chỉnh sửa ${activePlan.name}`}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Dùng giờ địa phương ({getUiTimeZone()}) và lưu cùng lộ trình hoàn chỉnh.
            </p>
            <p className="mt-3 flex items-center gap-2 text-sm" role="status">
              {isSaving ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {!isSaving && isDirty ? <CircleAlert aria-hidden="true" className="size-4" /> : null}
              {!isSaving && !isDirty ? (
                <CheckCircle2 aria-hidden="true" className="size-4" />
              ) : null}
              {isSaving
                ? 'Đang lưu thay đổi'
                : isDirty
                  ? 'Có thay đổi chưa lưu'
                  : saveConfirmation
                    ? 'Đã lưu thay đổi'
                    : 'Đã lưu tất cả thay đổi'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={secondaryButtonClassName}
              disabled={isSaving}
              onClick={exitPlanner}
              type="button"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Kế hoạch
            </button>
          </div>
        </header>
        <div className="mt-6 space-y-6">
          <StepIndicator step={step} />
          {referenceError ? (
            <FormError message="Dữ liệu drone hoặc pin không khả dụng. Hãy tải lại trang trước khi lưu." />
          ) : null}
          {activePlan !== null && !activePlan.routeComplete ? (
            <p className="border border-warning p-3 text-sm" role="status">
              Bản nháp chưa có lộ trình hoàn chỉnh. Hãy thêm điểm xuất phát và ít nhất một điểm hành
              trình trước khi lưu.
            </p>
          ) : null}
          <div ref={rootErrorRef} tabIndex={-1}>
            <FormError message={rootError} />
            {rootError === undefined || isSaving || routeConflict || activePlan === null ? null : (
              <button
                className={`${secondaryButtonClassName} mt-3`}
                onClick={retryRouteSave}
                type="button"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Thử lưu lại
              </button>
            )}
          </div>
          {routeConflict ? (
            <div className="border border-warning p-4" ref={conflictRef} role="alert" tabIndex={-1}>
              <p className="font-medium">Đã có phiên bản lộ trình mới hơn.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Các chỉnh sửa cục bộ vẫn đang hiển thị. Chỉ tải lại khi bạn sẵn sàng thay thế bằng
                phiên bản đã lưu mới nhất.
              </p>
              <button
                className={`${secondaryButtonClassName} mt-3`}
                disabled={isSaving}
                onClick={reloadLatest}
                type="button"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Tải phiên bản mới nhất
              </button>
            </div>
          ) : null}
          <FormErrorSummary errors={validationErrors} summaryRef={validationSummaryRef} />
          {step === 1 ? (
            <fieldset className="motion-step-enter space-y-5" disabled={isSaving}>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="flight-plan-name">
                  Tên kế hoạch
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
                  Drone đang hoạt động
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
                  {...droneField}
                  onChange={handleDroneChange}
                >
                  <option value="">
                    {dronesQuery.isLoading
                      ? 'Đang tải drone đang hoạt động...'
                      : 'Chọn drone đang hoạt động'}
                  </option>
                  {drones.map((drone) => (
                    <option key={drone.id} value={drone.id}>
                      {drone.displayName} (
                      {drone.configuration.type === 'STANDARD'
                        ? 'Mẫu tiêu chuẩn'
                        : 'Cấu hình tùy chỉnh'}
                      )
                    </option>
                  ))}
                </select>
                {!dronesQuery.isLoading && drones.length === 0 ? (
                  <p className="text-sm text-muted-foreground" role="status">
                    Không có drone đang hoạt động. Hãy thêm drone trước khi tạo kế hoạch.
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
            <fieldset className="motion-step-enter grid gap-5 md:grid-cols-2" disabled={isSaving}>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="flight-plan-battery">
                  Pin cho drone đã chọn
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
                      ? 'Hãy chọn drone trước'
                      : batteriesQuery.isLoading
                        ? 'Đang tải pin...'
                        : 'Chọn pin'}
                  </option>
                  {batteryReferenceError !== undefined ? (
                    <option disabled value={selectedBatteryId}>
                      {selectedBattery === undefined
                        ? 'Pin đã chọn không khả dụng'
                        : 'Pin đã chọn thuộc drone khác'}
                    </option>
                  ) : null}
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
                    Drone này chưa có pin đang hoạt động.
                  </p>
                ) : null}
                <FieldError
                  id="flight-plan-battery-error"
                  message={form.formState.errors.batteryId?.message}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="flight-plan-scheduled-at">
                  Thời gian dự kiến theo giờ địa phương
                </label>
                <input
                  aria-describedby={
                    form.formState.errors.scheduledAt === undefined
                      ? 'flight-plan-scheduled-at-help'
                      : 'flight-plan-scheduled-at-help flight-plan-scheduled-at-error'
                  }
                  aria-invalid={form.formState.errors.scheduledAt === undefined ? undefined : true}
                  className={inputClassName}
                  id="flight-plan-scheduled-at"
                  type="datetime-local"
                  {...form.register('scheduledAt')}
                />
                <p className="text-xs text-muted-foreground" id="flight-plan-scheduled-at-help">
                  Được lưu dưới dạng timestamp ISO theo múi giờ địa phương.
                </p>
                <FieldError
                  id="flight-plan-scheduled-at-error"
                  message={form.formState.errors.scheduledAt?.message}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="flight-plan-reserve">
                  Tỷ lệ pin dự phòng (%)
                </label>
                <input
                  aria-describedby={[
                    'flight-plan-reserve-help',
                    selectedReservePercent > FLIGHT_PLAN_RESERVE_PERCENT.recommendedMaximum
                      ? 'flight-plan-reserve-warning'
                      : null,
                    form.formState.errors.reservePercent === undefined
                      ? null
                      : 'flight-plan-reserve-error',
                  ]
                    .filter((value): value is string => value !== null)
                    .join(' ')}
                  aria-invalid={
                    form.formState.errors.reservePercent === undefined ? undefined : true
                  }
                  className={inputClassName}
                  id="flight-plan-reserve"
                  max={FLIGHT_PLAN_RESERVE_PERCENT.maximum}
                  min={FLIGHT_PLAN_RESERVE_PERCENT.minimum}
                  step="0.01"
                  type="number"
                  {...form.register('reservePercent', { valueAsNumber: true })}
                />
                <p className="text-xs text-muted-foreground" id="flight-plan-reserve-help">
                  Phần pin tối thiểu bạn muốn còn lại sau khi hoàn thành chuyến bay và quay về. Giá
                  trị càng cao thì phần pin có thể dùng cho lộ trình càng ít. Mức mặc định 20% cho
                  phép sử dụng tối đa khoảng 80% dung lượng pin hiệu dụng.
                </p>
                {selectedReservePercent > FLIGHT_PLAN_RESERVE_PERCENT.recommendedMaximum &&
                selectedReservePercent <= FLIGHT_PLAN_RESERVE_PERCENT.maximum ? (
                  <p
                    className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm text-warning"
                    id="flight-plan-reserve-warning"
                    role="status"
                  >
                    Mức dự phòng {selectedReservePercent}% cao hơn khoảng mặc định 20–25% và chỉ để
                    lại khoảng{' '}
                    {Math.max(0, 100 - selectedReservePercent)
                      .toFixed(2)
                      .replace(/\.00$/, '')}
                    % dung lượng hiệu dụng cho lộ trình. Phân tích có thể kết luận pin không đủ.
                  </p>
                ) : null}
                <FieldError
                  id="flight-plan-reserve-error"
                  message={form.formState.errors.reservePercent?.message}
                />
              </div>
            </fieldset>
          ) : null}
          {step < 3 ? (
            <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
              <button
                className={secondaryButtonClassName}
                disabled={step === 1 || isSaving}
                onClick={() => {
                  setValidationErrors([]);
                  setStep((step - 1) as WizardStep);
                }}
                type="button"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Quay lại
              </button>
              <button
                className={primaryButtonClassName}
                disabled={isSaving || referenceError}
                key="wizard-continue"
                onClick={() => void continueFromStep()}
                type="button"
              >
                Tiếp tục
                <ArrowRight aria-hidden="true" className="size-4" />
              </button>
            </div>
          ) : (
            <form
              className="motion-step-enter space-y-6"
              data-testid="flight-plan-final-form"
              noValidate
              onSubmit={handleFinalSaveSubmit}
            >
              <RouteEditor
                analysisOpen={analysisOpen}
                append={waypoints.append}
                calculation={calculationQuery.data}
                calculationError={calculationError}
                control={form.control}
                errors={form.formState.errors}
                fields={waypoints.fields}
                fitInitialRoute={activePlan !== null && activePlan.waypoints.length > 0}
                isCalculationLoading={calculationQuery.isLoading}
                isCalculationOutdated={isCalculationOutdated}
                isRouteDirty={isDirty}
                routeComplete={activePlan?.routeComplete ?? false}
                isSaving={isSaving}
                isWaypointPanelOpen={waypointPanelOpen}
                maximumSpeedMps={speedSpecification?.maximumSpeedMps}
                flightPlanId={activePlan?.id}
                focusTimelineKey={routeFocus?.timelineKey}
                move={waypoints.move}
                onAnalysisOpenChange={setAnalysisDrawerOpen}
                onCreatePoint={routePoint}
                onEditAnalysisInput={editAnalysisInput}
                onRetryCalculation={() => void calculationQuery.refetch()}
                onSaveForAnalysis={saveForAnalysis}
                onSelectedClientIdChange={setSelectedClientId}
                onWaypointPanelOpenChange={setWaypointPanelOpen}
                prepend={waypoints.prepend}
                register={form.register}
                remove={waypoints.remove}
                routeVersion={activePlan?.routeVersion}
                selectedClientId={selectedClientId}
                setValue={form.setValue}
              />
              <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
                <button
                  className={secondaryButtonClassName}
                  disabled={isSaving}
                  onClick={() => {
                    setValidationErrors([]);
                    setStep(2);
                  }}
                  type="button"
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  Quay lại
                </button>
                <button
                  className={primaryButtonClassName}
                  disabled={isSaving || referenceError}
                  key="wizard-final-save"
                  name="intent"
                  type="submit"
                  value={activePlan === null ? 'create-flight-plan' : 'save-flight-plan'}
                >
                  {isSaving ? (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <Save aria-hidden="true" className="size-4" />
                  )}
                  {isSaving
                    ? 'Đang lưu lộ trình...'
                    : activePlan === null
                      ? 'Tạo kế hoạch bay'
                      : 'Lưu kế hoạch bay'}
                </button>
              </div>
              {persistedPlan !== null && !persistedPlan.routeComplete && saveMutation.isError ? (
                <p className="text-sm text-warning" role="status">
                  Đã tạo bản nháp nhưng chưa lưu được lộ trình. Hãy sửa lộ trình và thử lại; hệ
                  thống sẽ không tạo kế hoạch trùng.
                </p>
              ) : null}
            </form>
          )}
        </div>
      </section>
      <ConfirmationDialog
        actionLabel={confirmation === 'reload' ? 'Bỏ thay đổi và tải lại' : 'Bỏ thay đổi và rời đi'}
        description={
          confirmation === 'reload'
            ? 'Các thay đổi cục bộ chưa lưu sẽ bị thay thế bằng phiên bản mới nhất trên máy chủ. Thao tác này không thể hoàn tác.'
            : 'Các thay đổi chưa lưu trong kế hoạch bay sẽ bị mất. Kế hoạch đã lưu trước đó không bị ảnh hưởng.'
        }
        intent="destructive"
        onConfirm={() => {
          if (confirmation === 'reload') {
            void performReloadLatest(true);
            return;
          }
          setConfirmation(null);
          router.push('/flight-plans');
        }}
        onOpenChange={(open) => !open && setConfirmation(null)}
        open={confirmation !== null}
        pending={reloadingLatest}
        pendingLabel="Đang tải phiên bản mới nhất..."
        title={
          confirmation === 'reload'
            ? 'Bỏ thay đổi và tải phiên bản mới nhất?'
            : 'Bỏ thay đổi chưa lưu?'
        }
      >
        {confirmationError === null ? null : <FormError message={confirmationError} />}
      </ConfirmationDialog>
    </FormProvider>
  );
}
