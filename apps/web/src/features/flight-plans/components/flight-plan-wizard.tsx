'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, RefreshCw } from 'lucide-react';
import { useRouter } from 'nextjs-toploader/app';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { FieldPath } from 'react-hook-form';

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
import type { FlightPlan, RouteWaypointInput } from '../types';
import {
  flightPlanFormSchema,
  localDateTimeToIso,
  type FlightPlanFormValues,
} from '../validation/flight-plan-schemas';
import { RouteEditor, type AnalysisInputSection, type SavedAnalysisTarget } from './route-editor';
import {
  FINAL_FLIGHT_PLAN_WIZARD_STEP,
  INITIAL_FLIGHT_PLAN_WIZARD_STEP,
} from './flight-plan-wizard-steps';
import { FlightPlanBatteryTimeStep, FlightPlanDroneStep } from './flight-plan-wizard-fields';
import {
  FlightPlanWizardContinueActions,
  FlightPlanWizardProgress,
} from './flight-plan-wizard-navigation';
import { FlightPlanWizardRouteStep } from './flight-plan-wizard-route-step';
import { useFlightPlanWizardNavigation } from './use-flight-plan-wizard-navigation';
import {
  createEmptyFlightPlanFormValues,
  createFlightPlanFormValues,
  createFlightPlanTemplateFormValues,
  createFlightPlanRoutePoint,
  getFlightPlanSpeedSpecification,
} from './flight-plan-wizard-values';
import { getBatteries, getDrones, droneQueryKeys } from '@web/features/drones/api/drone-api';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { cn } from '@web/lib/utils';
import { getUiTimeZone } from '@web/lib/date-time';
import { FormErrorSummary, FormLevelError } from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { useUnsavedNavigationBlocker } from '@web/components/shared/unsaved-navigation-guard';
import { buttonStyles } from '@web/components/ui/button';
import {
  flightPlanTemplateQueryKeys,
  getFlightPlanTemplate,
  createFlightPlanFromTemplate,
} from '@web/features/flight-plan-templates/api/flight-plan-template-api';
import { invalidateTemplateUse } from '@web/features/flight-plan-templates/cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '@web/features/flight-plan-templates/errors/flight-plan-template-error-messages';
import { ApiClientError } from '@web/features/auth/api/api-client';
import { DRONE_SPECIFICATION_UNAVAILABLE_MESSAGE } from '../errors/flight-plan-error-messages';

const secondaryButtonClassName = buttonStyles();

export type FlightPlanRouteFocus = Readonly<{
  segmentIndex?: number;
  timelineKey?: string;
  waypointOrder?: number;
}>;
type FlightPlanWizardProps =
  | Readonly<{ mode: 'create' }>
  | Readonly<{ mode: 'template'; templateId: string }>
  | Readonly<{ focus?: FlightPlanRouteFocus; mode: 'edit'; planId: string }>;
const submittingForms = new WeakSet<HTMLFormElement>();

function FormError({ message }: Readonly<{ message: string | undefined }>) {
  return message === undefined ? null : <FormLevelError>{message}</FormLevelError>;
}

export function FlightPlanWizard(props: FlightPlanWizardProps) {
  const isCreateMode = props.mode !== 'edit';
  const planId = props.mode === 'edit' ? props.planId : undefined;
  const templateId = props.mode === 'template' ? props.templateId : undefined;
  const routeFocus = props.mode === 'edit' ? props.focus : undefined;
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [persistedPlan, setPersistedPlan] = useState<FlightPlan | null>(null);
  const [waypointPanelOpen, setWaypointPanelOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [saveConfirmation, setSaveConfirmation] = useState(false);
  const [confirmation, setConfirmation] = useState<'exit' | 'reload' | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [reloadingLatest, setReloadingLatest] = useState(false);
  const initializedPlan = useRef(false);
  const appliedFocus = useRef(false);
  const rootErrorRef = useRef<HTMLDivElement | null>(null);
  const conflictRef = useRef<HTMLDivElement | null>(null);
  const validationSummaryRef = useRef<HTMLDivElement | null>(null);
  const form = useForm<FlightPlanFormValues>({
    defaultValues: createEmptyFlightPlanFormValues(),
    mode: 'onChange',
    resolver: zodResolver(flightPlanFormSchema),
  });
  const {
    continueFromCurrentStep,
    currentStep,
    goBack,
    goToStep,
    handleInvalidFinalSave,
    validationErrors,
  } = useFlightPlanWizardNavigation(form);
  const waypoints = useFieldArray({ control: form.control, name: 'waypoints' });
  const selectedDroneId = useWatch({ control: form.control, name: 'userDroneId' });
  const selectedBatteryId = useWatch({ control: form.control, name: 'batteryId' });
  const selectedRouteWaypoints = useWatch({ control: form.control, name: 'waypoints' });
  const detailQuery = useQuery({
    enabled: props.mode === 'edit',
    queryKey: flightPlanQueryKeys.detail(planId ?? 'new'),
    queryFn: () => getFlightPlan(request, planId as string),
  });
  const templateQuery = useQuery({
    enabled: props.mode === 'template',
    queryKey: flightPlanTemplateQueryKeys.detail(templateId ?? 'new'),
    queryFn: ({ signal }) => getFlightPlanTemplate(request, templateId as string, signal),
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
  const batteryReferenceError =
    !batteriesQuery.isSuccess || selectedBatteryId === ''
      ? undefined
      : selectedBattery === undefined
        ? 'Pin đã chọn không còn hoạt động hoặc không khả dụng. Hãy chọn pin đang hoạt động khác.'
        : selectedBattery.userDroneId !== selectedDroneId
          ? 'Pin đã chọn không thuộc drone này. Hãy chọn pin của drone đã chọn.'
          : undefined;
  const speedSpecification = getFlightPlanSpeedSpecification(selectedDrone);
  const droneSpecificationError =
    dronesQuery.isSuccess &&
    selectedDroneId !== '' &&
    selectedDrone?.flightPlanSpecification.available === false
      ? DRONE_SPECIFICATION_UNAVAILABLE_MESSAGE
      : undefined;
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
  useUnsavedNavigationBlocker(isDirty);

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
    if (!dronesQuery.isSuccess) return;
    if (droneSpecificationError !== undefined) {
      form.setError('userDroneId', {
        message: droneSpecificationError,
        type: 'drone-specification',
      });
      return;
    }
    if (form.getFieldState('userDroneId').error?.type === 'drone-specification') {
      form.clearErrors('userDroneId');
    }
  }, [droneSpecificationError, dronesQuery.isSuccess, form]);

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
    form.reset(createFlightPlanFormValues(detailQuery.data));
    setPersistedPlan(detailQuery.data);
    initializedPlan.current = true;
  }, [detailQuery.data, form]);

  useEffect(() => {
    if (templateQuery.data === undefined || initializedPlan.current) return;
    form.reset(createFlightPlanTemplateFormValues(templateQuery.data));
    initializedPlan.current = true;
  }, [form, templateQuery.data]);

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
    goToStep(FINAL_FLIGHT_PLAN_WIZARD_STEP);
    setWaypointPanelOpen(point !== undefined);
    setAnalysisOpen(routeFocus.timelineKey !== undefined);
    setSelectedClientId(point?.clientId ?? null);
    appliedFocus.current = true;
  }, [activePlan, form, goToStep, isCreateMode, routeFocus]);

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
      const route: readonly RouteWaypointInput[] = input.waypoints.map((waypoint, index) => ({
        altitudeMeters: waypoint.altitudeMeters,
        hoverSeconds: waypoint.hoverSeconds,
        latitude: waypoint.latitude,
        longitude: waypoint.longitude,
        order: index,
        speedMps: waypoint.speedMps,
        type: index === 0 ? 'HOME' : 'WAYPOINT',
      }));
      let plan: FlightPlan;
      if (activePlan === null) {
        if (!isCreateMode) {
          throw new Error('Cần tải kế hoạch bay trước khi cập nhật.');
        }
        if (props.mode === 'template') {
          return createFlightPlanFromTemplate(request, props.templateId, {
            ...metadata,
            waypoints: route,
          });
        }
        plan = await createFlightPlan(request, metadata);
      } else {
        plan = await updateFlightPlan(request, activePlan.id, {
          ...metadata,
          expectedRouteVersion: activePlan.routeVersion,
        });
      }

      setPersistedPlan(plan);
      return replaceFlightPlanWaypoints(request, plan.id, {
        expectedRouteVersion: plan.routeVersion,
        waypoints: route,
      });
    },
    onSuccess: async (plan, input) => {
      const selectedIndex = input.waypoints.findIndex(
        (waypoint) => waypoint.clientId === selectedClientId,
      );
      const canonicalValues = createFlightPlanFormValues(plan);
      form.clearErrors('root');
      form.reset(canonicalValues);
      setPersistedPlan(plan);
      setSelectedClientId(canonicalValues.waypoints[selectedIndex]?.clientId ?? null);
      setSaveConfirmation(true);
      await queryClient.invalidateQueries({ queryKey: flightPlanQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      if (templateId !== undefined) {
        await invalidateTemplateUse(queryClient, templateId);
      }
      queryClient.setQueryData(flightPlanQueryKeys.detail(plan.id), plan);
      if (isCreateMode) router.replace(`/flight-plans/${plan.id}`);
    },
    onError: (error: unknown) => {
      const message =
        props.mode === 'template'
          ? getFlightPlanTemplateErrorMessage(error, 'use')
          : getFlightPlanErrorMessage(error, 'save');
      if (
        props.mode === 'template' &&
        error instanceof ApiClientError &&
        error.options.code === 'DRONE_SPECIFICATION_UNAVAILABLE'
      ) {
        form.setError('userDroneId', { message, type: 'server' });
        goToStep(INITIAL_FLIGHT_PLAN_WIZARD_STEP);
      }
      form.setError('root', {
        message,
      });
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

  const saveFinalRoute = async (input: FlightPlanFormValues): Promise<FlightPlan | null> => {
    if (droneSpecificationError !== undefined) {
      form.setError('userDroneId', {
        message: droneSpecificationError,
        type: 'drone-specification',
      });
      goToStep(INITIAL_FLIGHT_PLAN_WIZARD_STEP);
      return null;
    }
    if (batteryReferenceError !== undefined) {
      form.setError('batteryId', { message: batteryReferenceError, type: 'battery-reference' });
      goToStep('battery-time');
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
      goToStep(FINAL_FLIGHT_PLAN_WIZARD_STEP);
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
    goToStep(section === 'route' ? FINAL_FLIGHT_PLAN_WIZARD_STEP : 'battery-time');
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
    if (!isCreateMode || currentStep !== FINAL_FLIGHT_PLAN_WIZARD_STEP || activePlan !== null) {
      return;
    }
    await saveFinalRoute(input);
  };

  const updateFlightPlanFromFinalAction = async (input: FlightPlanFormValues): Promise<void> => {
    if (currentStep !== FINAL_FLIGHT_PLAN_WIZARD_STEP || activePlan === null) return;
    await saveFinalRoute(input);
  };

  const handleFinalSaveSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = activePlan === null ? 'create-flight-plan' : 'save-flight-plan';
    const isExplicitFinalAction = submitter?.name === 'intent' && submitter.value === intent;
    if (currentStep !== FINAL_FLIGHT_PLAN_WIZARD_STEP || !isExplicitFinalAction) return;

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
      const latestValues = createFlightPlanFormValues(latestPlan);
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
    router.push(
      props.mode === 'template' ? `/flight-plan-templates/${props.templateId}` : '/flight-plans',
    );
  };

  if (detailQuery.isLoading || templateQuery.isLoading) {
    return (
      <div
        aria-label="Đang tải kế hoạch bay"
        className="h-80 animate-pulse border bg-muted"
        role="status"
      />
    );
  }
  if (detailQuery.isError || templateQuery.isError) {
    const error = detailQuery.error ?? templateQuery.error;
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void (detailQuery.isError ? detailQuery.refetch() : templateQuery.refetch())}
        resourceName={props.mode === 'template' ? 'mẫu kế hoạch' : 'kế hoạch bay'}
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
        className={cn(
          'mx-auto w-full',
          currentStep === FINAL_FLIGHT_PLAN_WIZARD_STEP ? 'max-w-none' : 'max-w-6xl',
        )}
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div>
            <h1 className="text-2xl font-semibold" id="flight-plan-editor-heading">
              {props.mode === 'template'
                ? `Tạo kế hoạch từ ${templateQuery.data?.name ?? 'mẫu'}`
                : activePlan === null
                  ? 'Kế hoạch bay mới'
                  : `Chỉnh sửa ${activePlan.name}`}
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
          <FlightPlanWizardProgress currentStep={currentStep} />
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
          {currentStep === INITIAL_FLIGHT_PLAN_WIZARD_STEP ? (
            <FlightPlanDroneStep
              drones={drones}
              isLoading={dronesQuery.isLoading}
              isSaving={isSaving}
            />
          ) : null}
          {currentStep === 'battery-time' ? (
            <FlightPlanBatteryTimeStep
              batteries={batteries}
              batteryReferenceError={batteryReferenceError}
              drones={drones}
              isLoading={batteriesQuery.isLoading}
              isSaving={isSaving}
            />
          ) : null}
          {currentStep !== FINAL_FLIGHT_PLAN_WIZARD_STEP ? (
            <FlightPlanWizardContinueActions
              currentStep={currentStep}
              disabled={isSaving || referenceError}
              isSaving={isSaving}
              onBack={goBack}
              onContinue={() => void continueFromCurrentStep(batteryReferenceError)}
            />
          ) : (
            <FlightPlanWizardRouteStep
              isCreate={activePlan === null}
              isSaving={isSaving}
              onBack={goBack}
              onSubmit={handleFinalSaveSubmit}
              referenceError={referenceError}
              showDraftSaveFailure={
                persistedPlan !== null && !persistedPlan.routeComplete && saveMutation.isError
              }
            >
              <RouteEditor
                analysisOpen={analysisOpen}
                append={waypoints.append}
                calculation={calculationQuery.data}
                calculationError={calculationError}
                control={form.control}
                errors={form.formState.errors}
                fields={waypoints.fields}
                fitInitialRoute={
                  (activePlan !== null && activePlan.waypoints.length > 0) ||
                  props.mode === 'template'
                }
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
                onCreatePoint={createFlightPlanRoutePoint}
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
            </FlightPlanWizardRouteStep>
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
          router.push(
            props.mode === 'template'
              ? `/flight-plan-templates/${props.templateId}`
              : '/flight-plans',
          );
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
