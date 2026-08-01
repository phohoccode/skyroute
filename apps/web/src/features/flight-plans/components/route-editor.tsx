'use client';

import { House, ListPlus, MapPin, Minus, MoveDown, MoveUp } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Control,
  FieldArrayWithId,
  FieldErrors,
  FieldPath,
  UseFieldArrayAppend,
  UseFieldArrayMove,
  UseFieldArrayRemove,
  UseFormRegister,
  UseFormSetValue,
} from 'react-hook-form';
import { useWatch } from 'react-hook-form';

import { LazyRouteMap } from './lazy-route-map';
import { RouteCalculationPanel } from './route-calculation-panel';
import { AnalysisPanel } from './analysis-panel';
import { AnalysisModal } from './analysis-modal';
import { RestrictedZoneResults } from './restricted-zone-results';
import { WeatherResults } from './weather-results';
import { TerrainResults } from './terrain-results';
import { BatteryResults } from './battery-results';
import type { RouteCalculation } from '../types';
import type { FlightPlanFormValues } from '../validation/flight-plan-schemas';
import {
  analysisQueryKeys,
  getAnalysisBattery,
  getAnalysisWeather,
  getAnalysisTerrain,
  getLatestAnalyses,
  getRestrictedZones,
  refreshAnalysisWeather,
  retryAnalysis,
  submitAnalysis,
} from '../api/analysis-api';
import { useAnalysisProgress } from '../hooks/use-analysis-progress';
import { ApiClientError } from '@web/features/auth/api/api-client';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';

export type PlannerTab = 'MAP' | 'WAYPOINTS';

type RoutePointValues = FlightPlanFormValues['waypoints'][number];
type RouteField = FieldArrayWithId<FlightPlanFormValues, 'waypoints', 'id'>;
type InteractionMode = 'ADD_WAYPOINT' | 'SET_HOME' | null;
type RouteEditorProps = Readonly<{
  activeTab: PlannerTab;
  analysisOpen: boolean;
  append: UseFieldArrayAppend<FlightPlanFormValues, 'waypoints'>;
  calculation: RouteCalculation | undefined;
  calculationError: string | undefined;
  control: Control<FlightPlanFormValues>;
  errors: FieldErrors<FlightPlanFormValues>;
  fields: readonly RouteField[];
  fitInitialRoute: boolean;
  isCalculationLoading: boolean;
  isCalculationOutdated: boolean;
  isRouteDirty?: boolean;
  isSaving: boolean;
  layoutVersion: number;
  maximumSpeedMps: number | undefined;
  flightPlanId?: string;
  focusTimelineKey?: string;
  routeVersion?: number;
  move: UseFieldArrayMove;
  onActiveTabChange(tab: PlannerTab): void;
  onAnalysisOpenChange(open: boolean): void;
  onCreatePoint(type: 'HOME' | 'WAYPOINT', longitude?: number, latitude?: number): RoutePointValues;
  onRetryCalculation(): void;
  onSelectedClientIdChange(clientId: string | null): void;
  register: UseFormRegister<FlightPlanFormValues>;
  remove: UseFieldArrayRemove;
  selectedClientId: string | null;
  setValue: UseFormSetValue<FlightPlanFormValues>;
  speedSource: string | undefined;
}>;

const inputClassName =
  'motion-control h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

function FieldError({ message, id }: Readonly<{ id: string; message: string | undefined }>) {
  return message === undefined ? null : (
    <p className="motion-feedback-enter text-sm text-destructive" id={id}>
      {message}
    </p>
  );
}

function pointLabel(point: RoutePointValues, index: number): string {
  return index === 0 ? 'Điểm xuất phát' : `Điểm hành trình ${index}`;
}

export function RouteEditor({
  activeTab,
  analysisOpen,
  append,
  calculation,
  calculationError,
  control,
  errors,
  fields,
  fitInitialRoute,
  isCalculationLoading,
  isCalculationOutdated,
  isRouteDirty = false,
  isSaving,
  layoutVersion,
  maximumSpeedMps,
  flightPlanId,
  focusTimelineKey,
  routeVersion,
  move,
  onActiveTabChange,
  onAnalysisOpenChange,
  onCreatePoint,
  onRetryCalculation,
  onSelectedClientIdChange,
  register,
  remove,
  selectedClientId,
  setValue,
  speedSource,
}: RouteEditorProps) {
  const { request, stream } = useAuth();
  const queryClient = useQueryClient();
  const points = useWatch({ control, name: 'waypoints' });
  const planName = useWatch({ control, name: 'name' });
  const [interactionMode, setInteractionMode] = useState<InteractionMode>(null);
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [previousAnalysisId, setPreviousAnalysisId] = useState<string | null>(null);
  const [selectedRestrictedZoneId, setSelectedRestrictedZoneId] = useState<string | null>(null);
  const [selectedRestrictedZoneFindingKey, setSelectedRestrictedZoneFindingKey] = useState<
    string | null
  >(null);
  const [selectedWeatherSampleKey, setSelectedWeatherSampleKey] = useState<string | null>(null);
  const [selectedTerrainSampleKey, setSelectedTerrainSampleKey] = useState<string | null>(null);
  const [selectedBatteryTimelineKey, setSelectedBatteryTimelineKey] = useState<string | null>(
    focusTimelineKey ?? null,
  );
  const [announcement, setAnnouncement] = useState('');
  const cardRefs = useRef(new Map<string, HTMLFieldSetElement>());
  const actionRefs = useRef(new Map<string, HTMLButtonElement>());
  const submissionLockRef = useRef(false);
  const retryLockRef = useRef(false);
  const focusClientIdRef = useRef<string | null>(null);
  const focusActionRef = useRef<string | null>(null);
  const hydratedAnalysisPlanRef = useRef<string | null>(null);
  const latestAnalysesQuery = useQuery({
    enabled: flightPlanId !== undefined,
    queryFn: () => {
      if (flightPlanId === undefined) throw new Error('PLAN_NOT_SAVED');
      return getLatestAnalyses(request, flightPlanId);
    },
    queryKey: analysisQueryKeys.latestForPlan(flightPlanId ?? 'new'),
    retry: (failureCount, error) =>
      !(error instanceof ApiClientError && error.options.status === 401) && failureCount < 2,
    staleTime: 30_000,
  });
  const analysisProgress = useAnalysisProgress(analysisId, request, stream, analysisOpen);
  const hydratedAnalysis = latestAnalysesQuery.data?.latestAttempt ?? null;
  const analysisState =
    analysisProgress.state ??
    (hydratedAnalysis?.analysisId === analysisId ? hydratedAnalysis : null);
  const restrictedZonesQuery = useQuery({
    enabled:
      analysisId !== null &&
      analysisState?.status === 'COMPLETED' &&
      !analysisState.outdated &&
      !isRouteDirty,
    queryFn: () => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return getRestrictedZones(request, analysisId);
    },
    queryKey: ['analysis', 'restricted-zones', analysisId],
    retry: (failureCount, error) =>
      !(error instanceof ApiClientError && error.options.status === 401) && failureCount < 2,
    staleTime: 60_000,
  });
  const analysisIsTerminal =
    analysisState?.status === 'COMPLETED' || analysisState?.status === 'FAILED';
  const batteryStageReached = analysisState?.progressStage === 'BATTERY_ESTIMATION';
  const currentAnalysisStatus = analysisState?.status;
  const batteryQuery = useQuery({
    enabled: analysisId !== null && (analysisIsTerminal || batteryStageReached),
    queryFn: () => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return getAnalysisBattery(request, analysisId);
    },
    queryKey: analysisQueryKeys.battery(analysisId ?? 'none'),
    retry: (failureCount, error) =>
      !(error instanceof ApiClientError && error.options.status === 401) && failureCount < 2,
    staleTime: 60_000,
  });
  const weatherQuery = useQuery({
    enabled: analysisId !== null && analysisIsTerminal,
    queryFn: () => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return getAnalysisWeather(request, analysisId);
    },
    queryKey: analysisQueryKeys.weather(analysisId ?? 'none'),
    retry: (failureCount, error) =>
      !(error instanceof ApiClientError && error.options.status === 401) && failureCount < 2,
    staleTime: 60_000,
  });
  const terrainQuery = useQuery({
    enabled: analysisId !== null && analysisIsTerminal,
    queryFn: () => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return getAnalysisTerrain(request, analysisId);
    },
    queryKey: analysisQueryKeys.terrain(analysisId ?? 'none'),
    retry: (failureCount, error) =>
      !(error instanceof ApiClientError && error.options.status === 401) && failureCount < 2,
    staleTime: 60_000,
  });
  const previousWeatherQuery = useQuery({
    enabled: previousAnalysisId !== null && !analysisIsTerminal,
    queryFn: () => {
      if (previousAnalysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return getAnalysisWeather(request, previousAnalysisId);
    },
    queryKey: analysisQueryKeys.weather(previousAnalysisId ?? 'none'),
    staleTime: Infinity,
  });
  const previousBatteryQuery = useQuery({
    enabled: previousAnalysisId !== null && !analysisIsTerminal,
    queryFn: () => {
      if (previousAnalysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return getAnalysisBattery(request, previousAnalysisId);
    },
    queryKey: analysisQueryKeys.battery(previousAnalysisId ?? 'none'),
    staleTime: Infinity,
  });
  const weatherRefreshMutation = useMutation({
    mutationFn: () => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return refreshAnalysisWeather(request, analysisId);
    },
    onSuccess: (submission) => {
      queryClient.invalidateQueries({ queryKey: analysisQueryKeys.weather(submission.id) });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      selectAnalysis(submission.id);
    },
  });
  const restrictedZones = restrictedZonesQuery.data?.zones ?? [];
  const visibleWeather = weatherQuery.data ?? previousWeatherQuery.data;
  const weatherShowsPrevious =
    weatherQuery.data === undefined && previousWeatherQuery.data !== undefined;
  const visibleBattery = batteryQuery.data ?? previousBatteryQuery.data;
  const batteryShowsPrevious =
    batteryQuery.data === undefined && previousBatteryQuery.data !== undefined;

  const selectAnalysis = useCallback((nextAnalysisId: string): void => {
    setAnalysisId((currentAnalysisId) => {
      if (currentAnalysisId !== null && currentAnalysisId !== nextAnalysisId) {
        setPreviousAnalysisId(currentAnalysisId);
      }
      return nextAnalysisId;
    });
    setSelectedRestrictedZoneId(null);
    setSelectedRestrictedZoneFindingKey(null);
    setSelectedWeatherSampleKey(null);
    setSelectedTerrainSampleKey(null);
    setSelectedBatteryTimelineKey(null);
  }, []);

  useEffect(() => {
    if (
      flightPlanId === undefined ||
      latestAnalysesQuery.data === undefined ||
      hydratedAnalysisPlanRef.current === flightPlanId
    ) {
      return;
    }
    hydratedAnalysisPlanRef.current = flightPlanId;
    const latest = latestAnalysesQuery.data.latestAttempt ?? null;
    if (analysisId === null && latest !== null) selectAnalysis(latest.analysisId);
  }, [analysisId, flightPlanId, latestAnalysesQuery.data, selectAnalysis]);

  const submission = useMutation({
    mutationFn: () => {
      if (flightPlanId === undefined || routeVersion === undefined) {
        throw new Error('PLAN_NOT_SAVED');
      }
      return submitAnalysis(request, flightPlanId, routeVersion);
    },
    onSuccess: (result) => selectAnalysis(result.id),
    onSettled: () => {
      submissionLockRef.current = false;
    },
  });
  const retry = useMutation({
    mutationFn: () => {
      if (analysisId === null) throw new Error('ANALYSIS_NOT_SELECTED');
      return retryAnalysis(request, analysisId);
    },
    onSuccess: (result) => selectAnalysis(result.id),
    onSettled: () => {
      retryLockRef.current = false;
    },
  });
  const canAnalyze = flightPlanId !== undefined && routeVersion !== undefined && !isRouteDirty;
  const startAnalysis = (): void => {
    if (!canAnalyze || submissionLockRef.current || submission.isPending) return;
    submissionLockRef.current = true;
    submission.mutate();
  };
  const retryCurrentAnalysis = (): void => {
    if (analysisId === null || retryLockRef.current || retry.isPending) return;
    retryLockRef.current = true;
    retry.mutate();
  };

  useEffect(() => {
    const refreshSignal = batteryStageReached
      ? 'BATTERY_ESTIMATION'
      : analysisIsTerminal
        ? `TERMINAL:${analysisState?.status ?? 'UNKNOWN'}`
        : null;
    if (analysisId === null || refreshSignal === null) return;
    void queryClient.invalidateQueries({ queryKey: analysisQueryKeys.battery(analysisId) });
  }, [analysisId, analysisIsTerminal, analysisState?.status, batteryStageReached, queryClient]);

  useEffect(() => {
    if (currentAnalysisStatus === undefined) return;
    void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
  }, [currentAnalysisStatus, queryClient]);

  useEffect(() => {
    if (!analysisOpen || selectedBatteryTimelineKey === null) return;
    document.getElementById(`battery-timeline-${selectedBatteryTimelineKey}`)?.focus({
      preventScroll: false,
    });
  }, [analysisOpen, selectedBatteryTimelineKey]);

  useEffect(() => {
    if (selectedClientId === null) return;
    cardRefs.current.get(selectedClientId)?.scrollIntoView?.({ block: 'nearest' });
  }, [fields, selectedClientId]);

  useEffect(() => {
    const clientId = focusClientIdRef.current;
    if (clientId === null) return;
    cardRefs.current.get(clientId)?.focus({ preventScroll: true });
    focusClientIdRef.current = null;
  }, [points]);

  useEffect(() => {
    const action = focusActionRef.current;
    if (action === null) return;
    actionRefs.current.get(action)?.focus({ preventScroll: true });
    focusActionRef.current = null;
  }, [points]);

  const selectPoint = (clientId: string): void => {
    onSelectedClientIdChange(clientId);
    setInteractionMode(null);
  };

  const updateCoordinates = (clientId: string, longitude: number, latitude: number): void => {
    const index = points.findIndex((point) => point.clientId === clientId);
    if (index < 0) return;
    setValue(`waypoints.${index}.longitude`, longitude, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue(`waypoints.${index}.latitude`, latitude, { shouldDirty: true, shouldValidate: true });
    onSelectedClientIdChange(clientId);
  };

  const addWaypoint = (longitude?: number, latitude?: number): void => {
    const point = onCreatePoint('WAYPOINT', longitude, latitude);
    append(point, { shouldFocus: false });
    onSelectedClientIdChange(point.clientId);
    focusClientIdRef.current = point.clientId;
    setInteractionMode(null);
    setAnnouncement(`Đã thêm điểm hành trình ${points.length}.`);
  };

  const removeWaypoint = (index: number): void => {
    const removed = points[index];
    const nextPoint = points[index + 1] ?? points[index - 1] ?? null;
    if (removed === undefined) return;
    remove(index);
    onSelectedClientIdChange(nextPoint?.clientId ?? null);
    focusClientIdRef.current = nextPoint?.clientId ?? null;
    setAnnouncement(`Đã xóa ${pointLabel(removed, index)}.`);
  };

  const reorderWaypoint = (index: number, direction: 'DOWN' | 'UP'): void => {
    const point = points[index];
    if (point === undefined) return;
    const nextIndex = direction === 'UP' ? index - 1 : index + 1;
    move(index, nextIndex);
    onSelectedClientIdChange(point.clientId);
    focusActionRef.current = `${point.clientId}:${direction === 'UP' ? 'DOWN' : 'UP'}`;
    setAnnouncement(
      `Đã di chuyển điểm hành trình ${index} ${direction === 'UP' ? 'lên' : 'xuống'}.`,
    );
  };

  const handleMapClick = (longitude: number, latitude: number): void => {
    if (interactionMode === 'SET_HOME') {
      const home = points[0];
      if (home !== undefined) updateCoordinates(home.clientId, longitude, latitude);
      setInteractionMode(null);
      return;
    }
    if (interactionMode === 'ADD_WAYPOINT') addWaypoint(longitude, latitude);
  };

  const tabs: readonly Readonly<{ id: PlannerTab; label: string }>[] = [
    { id: 'MAP', label: 'Bản đồ' },
    { id: 'WAYPOINTS', label: 'Điểm hành trình' },
  ];

  return (
    <section aria-label="Trình lập lộ trình" className="space-y-4">
      <p aria-atomic="true" aria-live="polite" className="sr-only" role="status">
        {announcement}
      </p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Các điểm lộ trình</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Đặt điểm xuất phát, thêm điểm hành trình hoặc chỉnh sửa chi tiết lộ trình trong bảng
            điều khiển.
          </p>
          {maximumSpeedMps === undefined ? (
            <p className="mt-1 text-sm text-warning">
              Chọn drone đang hoạt động để xem giới hạn tốc độ.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Tốc độ tối đa: {maximumSpeedMps} m/s. Nguồn: {speedSource}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            aria-pressed={interactionMode === 'SET_HOME'}
            className={secondaryButtonClassName}
            disabled={isSaving}
            onClick={() => setInteractionMode((mode) => (mode === 'SET_HOME' ? null : 'SET_HOME'))}
            type="button"
          >
            <House aria-hidden="true" className="size-4" />
            Đặt điểm xuất phát
          </button>
          <button
            aria-pressed={interactionMode === 'ADD_WAYPOINT'}
            className={secondaryButtonClassName}
            disabled={isSaving}
            onClick={() =>
              setInteractionMode((mode) => (mode === 'ADD_WAYPOINT' ? null : 'ADD_WAYPOINT'))
            }
            type="button"
          >
            <MapPin aria-hidden="true" className="size-4" />
            Chọn điểm trên bản đồ
          </button>
          <button
            className={secondaryButtonClassName}
            disabled={isSaving}
            onClick={() => addWaypoint()}
            type="button"
          >
            <ListPlus aria-hidden="true" className="size-4" />
            Nhập tọa độ thủ công
          </button>
        </div>
      </div>
      <div
        aria-label="Chế độ xem trình lập kế hoạch"
        className="flex border-b lg:hidden"
        role="tablist"
      >
        {tabs.map((tab) => (
          <button
            aria-controls={`planner-${tab.id.toLowerCase()}-panel`}
            aria-selected={activeTab === tab.id}
            className={
              activeTab === tab.id
                ? 'motion-control min-h-11 min-w-24 border-b-2 border-primary px-3 py-2 text-sm font-medium'
                : 'motion-control min-h-11 min-w-24 px-3 py-2 text-sm text-muted-foreground'
            }
            id={`planner-${tab.id.toLowerCase()}-tab`}
            key={tab.id}
            onClick={() => onActiveTabChange(tab.id)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,26rem)]">
        <section
          aria-labelledby="planner-map-tab"
          className={activeTab === 'MAP' ? 'motion-state-enter min-w-0' : 'min-w-0 max-lg:hidden'}
          id="planner-map-panel"
          role="tabpanel"
        >
          <LazyRouteMap
            fitInitialRoute={fitInitialRoute}
            interactionMode={isSaving ? null : interactionMode}
            isEditable={!isSaving}
            layoutVersion={layoutVersion}
            onMapClick={handleMapClick}
            onPointDragEnd={updateCoordinates}
            onClearRestrictedZoneSelection={() => {
              setSelectedRestrictedZoneId(null);
              setSelectedRestrictedZoneFindingKey(null);
            }}
            onSelectPoint={(clientId) => {
              selectPoint(clientId);
              const pointIndex = points.findIndex((point) => point.clientId === clientId);
              const timelinePoint = visibleBattery?.timeline.find(
                (point) =>
                  point.waypointOrder === pointIndex && point.eventType === 'WAYPOINT_ARRIVAL',
              );
              if (timelinePoint !== undefined) {
                setSelectedBatteryTimelineKey(timelinePoint.timelineKey);
                onAnalysisOpenChange(true);
                return;
              }
              onActiveTabChange('WAYPOINTS');
            }}
            onSelectRestrictedZone={(zoneId, findingKey) => {
              const zone = restrictedZones.find((candidate) => candidate.id === zoneId);
              setSelectedRestrictedZoneId(zoneId);
              setSelectedRestrictedZoneFindingKey(findingKey ?? zone?.findings[0]?.key ?? null);
            }}
            points={points}
            selectedClientId={selectedClientId}
            selectedRestrictedZoneFindingKey={selectedRestrictedZoneFindingKey}
            selectedRestrictedZoneId={selectedRestrictedZoneId}
            restrictedZoneScheduledAt={restrictedZonesQuery.data?.scheduledAt ?? null}
            restrictedZones={restrictedZones}
            onSelectWeatherSample={(sampleKey) => {
              setSelectedWeatherSampleKey(sampleKey);
              onAnalysisOpenChange(true);
            }}
            selectedWeatherSampleKey={selectedWeatherSampleKey}
            selectedTerrainLocation={
              terrainQuery.data?.samples.find(
                (sample) => sample.sampleKey === selectedTerrainSampleKey,
              ) ?? null
            }
            onSelectBatteryTimeline={(timelineKey) => {
              setSelectedBatteryTimelineKey(timelineKey);
              onAnalysisOpenChange(true);
            }}
            selectedBatteryLocation={(() => {
              const point = visibleBattery?.timeline.find(
                (candidate) => candidate.timelineKey === selectedBatteryTimelineKey,
              );
              return point?.latitude === null ||
                point?.latitude === undefined ||
                point.longitude === null ||
                point.longitude === undefined
                ? null
                : {
                    latitude: point.latitude,
                    longitude: point.longitude,
                    segmentType: point.segmentType,
                    timelineKey: point.timelineKey,
                  };
            })()}
            weatherSamples={visibleWeather?.samples ?? []}
          />
        </section>
        <aside
          aria-labelledby="planner-waypoints-tab"
          className={
            activeTab === 'WAYPOINTS'
              ? 'motion-state-enter min-w-0 border bg-card'
              : 'min-w-0 border bg-card max-lg:hidden'
          }
          id="planner-waypoints-panel"
          role="tabpanel"
        >
          <div className="z-10 border-b bg-card p-4">
            <h3 className="font-semibold" id="planner-waypoints-tab">
              Điểm hành trình
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{points.length} điểm lộ trình.</p>
            <FieldError id="flight-plan-waypoints-error" message={errors.waypoints?.message} />
          </div>
          <div className="space-y-3 p-4">
            {fields.map((field, index) => {
              const point = points[index];
              if (point === undefined) return null;
              const pointErrors = errors.waypoints?.[index];
              const label = pointLabel(point, index);
              const selected = point.clientId === selectedClientId;
              const fieldDefinitions: readonly Readonly<{
                id: Exclude<keyof RoutePointValues, 'clientId' | 'type'>;
                label: string;
                max?: number;
                min?: number;
                step: string;
              }>[] = [
                { id: 'latitude', label: 'Vĩ độ', max: 90, min: -90, step: 'any' },
                { id: 'longitude', label: 'Kinh độ', max: 180, min: -180, step: 'any' },
                { id: 'altitudeMeters', label: 'Độ cao (m)', max: 10_000, min: 0, step: '0.001' },
                {
                  id: 'speedMps',
                  label: 'Tốc độ (m/s)',
                  max: maximumSpeedMps,
                  min: 0.001,
                  step: '0.001',
                },
                { id: 'hoverSeconds', label: 'Bay treo (giây)', max: 86_400, min: 0, step: '0.01' },
              ];

              return (
                <fieldset
                  aria-label={label}
                  className={
                    selected
                      ? 'motion-status border-2 border-primary bg-primary/5 p-4 shadow-sm'
                      : 'motion-status border p-4'
                  }
                  key={field.id}
                  onFocus={() => onSelectedClientIdChange(point.clientId)}
                  ref={(element) => {
                    if (element === null) cardRefs.current.delete(point.clientId);
                    else cardRefs.current.set(point.clientId, element);
                  }}
                  tabIndex={-1}
                >
                  <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
                    {index === 0 ? <House aria-hidden="true" className="size-4" /> : null}
                    {label}
                    {selected ? <span className="text-xs font-normal">Đã chọn</span> : null}
                  </legend>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>
                      {index === 0
                        ? 'Lộ trình phải bắt đầu tại đây.'
                        : 'Thứ tự lộ trình được duy trì tự động.'}
                    </span>
                    {index > 0 ? (
                      <span className="flex flex-wrap gap-2">
                        <button
                          aria-label={`Di chuyển điểm hành trình ${index} lên`}
                          className={secondaryButtonClassName}
                          data-route-action="move-up"
                          disabled={isSaving || index <= 1}
                          onClick={() => reorderWaypoint(index, 'UP')}
                          ref={(element) => {
                            const key = `${point.clientId}:UP`;
                            if (element === null) actionRefs.current.delete(key);
                            else actionRefs.current.set(key, element);
                          }}
                          type="button"
                        >
                          <MoveUp aria-hidden="true" className="size-4" />
                          Di chuyển lên
                        </button>
                        <button
                          aria-label={`Di chuyển điểm hành trình ${index} xuống`}
                          className={secondaryButtonClassName}
                          data-route-action="move-down"
                          disabled={isSaving || index >= fields.length - 1}
                          onClick={() => reorderWaypoint(index, 'DOWN')}
                          ref={(element) => {
                            const key = `${point.clientId}:DOWN`;
                            if (element === null) actionRefs.current.delete(key);
                            else actionRefs.current.set(key, element);
                          }}
                          type="button"
                        >
                          <MoveDown aria-hidden="true" className="size-4" />
                          Di chuyển xuống
                        </button>
                        <button
                          aria-label={`Xóa điểm hành trình ${index}`}
                          className={secondaryButtonClassName}
                          disabled={isSaving}
                          onClick={() => removeWaypoint(index)}
                          type="button"
                        >
                          <Minus aria-hidden="true" className="size-4" />
                          Xóa
                        </button>
                      </span>
                    ) : null}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {fieldDefinitions.map((definition) => {
                      const path =
                        `waypoints.${index}.${definition.id}` as FieldPath<FlightPlanFormValues>;
                      const speedLimitError =
                        definition.id === 'speedMps' &&
                        maximumSpeedMps !== undefined &&
                        point.speedMps > maximumSpeedMps
                          ? `Tốc độ không được vượt quá ${maximumSpeedMps} m/s.`
                          : undefined;
                      const error = speedLimitError ?? pointErrors?.[definition.id]?.message;
                      const errorId = `${path}-error`;
                      return (
                        <div className="space-y-2" key={definition.id}>
                          <label className="text-sm font-medium" htmlFor={path}>
                            {definition.label}
                          </label>
                          <input
                            aria-describedby={error === undefined ? undefined : errorId}
                            aria-invalid={error === undefined ? undefined : true}
                            className={inputClassName}
                            disabled={isSaving}
                            id={path}
                            max={definition.max}
                            min={definition.min}
                            step={definition.step}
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
            })}
          </div>
        </aside>
      </div>
      <AnalysisModal
        analysisId={analysisId}
        analysisState={analysisState}
        canAnalyze={canAnalyze}
        flightPlanId={flightPlanId}
        isOpen={analysisOpen}
        isRouteDirty={isRouteDirty}
        isSubmitting={submission.isPending}
        onOpenChange={onAnalysisOpenChange}
        onStart={startAnalysis}
        planName={planName}
        routeVersion={routeVersion}
      >
        <div className="min-w-0 space-y-8">
          <AnalysisPanel
            analysisId={analysisId}
            connection={analysisProgress.connection}
            isLongQueued={analysisProgress.isLongQueued}
            isRetrying={retry.isPending}
            isRouteDirty={isRouteDirty}
            isSubmitting={submission.isPending}
            onRefresh={analysisProgress.refresh}
            onRetry={retryCurrentAnalysis}
            onSubmit={startAnalysis}
            retryError={retry.error}
            state={analysisState}
            submissionError={submission.error}
          />
          <div className="min-w-0 border-t pt-8">
            <RouteCalculationPanel
              calculation={calculation}
              error={calculationError}
              isLoading={isCalculationLoading}
              isOutdated={isCalculationOutdated}
              onRetry={onRetryCalculation}
            />
          </div>
          {flightPlanId === undefined ||
          analysisId === null ||
          analysisState?.status !== 'COMPLETED' ? null : (
            <section aria-labelledby="analysis-details-heading" className="min-w-0 border-t pt-8">
              <div>
                <h3 className="text-lg font-semibold" id="analysis-details-heading">
                  Kết quả phân tích chi tiết
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Xem dữ liệu và phát hiện theo từng nguồn đã được xử lý cho lần phân tích này.
                </p>
              </div>
              <div className="mt-6 min-w-0 space-y-10">
                <RestrictedZoneResults
                  analysis={restrictedZonesQuery.data}
                  error={restrictedZonesQuery.isError}
                  isLoading={restrictedZonesQuery.isLoading}
                  isOutdated={analysisState.outdated}
                  isRouteDirty={isRouteDirty}
                  onRetry={() => void restrictedZonesQuery.refetch()}
                  onSelect={(zoneId, findingKey) => {
                    setSelectedRestrictedZoneId(zoneId);
                    setSelectedRestrictedZoneFindingKey(findingKey);
                  }}
                  selectedFindingKey={selectedRestrictedZoneFindingKey}
                />
                <BatteryResults
                  analysis={batteryQuery.data}
                  error={batteryQuery.isError && previousBatteryQuery.data === undefined}
                  isLoading={batteryQuery.isLoading && previousBatteryQuery.data === undefined}
                  isPreviousResult={batteryShowsPrevious}
                  isRouteDirty={isRouteDirty}
                  isRunning={false}
                  onRetry={() => void batteryQuery.refetch()}
                  onSelectTimelinePoint={(timelineKey) => {
                    setSelectedBatteryTimelineKey(timelineKey);
                    onAnalysisOpenChange(false);
                    onActiveTabChange('MAP');
                  }}
                  previousAnalysis={previousBatteryQuery.data}
                  selectedTimelineKey={selectedBatteryTimelineKey}
                />
                <TerrainResults
                  analysis={terrainQuery.data}
                  error={terrainQuery.isError}
                  isLoading={terrainQuery.isLoading}
                  onRetry={() => void terrainQuery.refetch()}
                  onSelectSample={(sampleKey) => {
                    setSelectedTerrainSampleKey(sampleKey);
                    onAnalysisOpenChange(false);
                    onActiveTabChange('MAP');
                  }}
                  selectedSampleKey={selectedTerrainSampleKey}
                />
                <div className="min-w-0">
                  <WeatherResults
                    analysis={visibleWeather}
                    error={weatherQuery.isError && visibleWeather === undefined}
                    isLoading={weatherQuery.isLoading && visibleWeather === undefined}
                    isPreviousResult={weatherShowsPrevious}
                    isRefreshing={weatherRefreshMutation.isPending}
                    isRouteDirty={isRouteDirty}
                    onRefresh={() => void weatherRefreshMutation.mutateAsync()}
                    onRetry={() => void weatherQuery.refetch()}
                    onSelectSample={(sampleKey) => {
                      setSelectedWeatherSampleKey(sampleKey);
                      onAnalysisOpenChange(false);
                      onActiveTabChange('MAP');
                    }}
                    previousAnalysis={previousWeatherQuery.data}
                    selectedSampleKey={selectedWeatherSampleKey}
                  />
                  {weatherRefreshMutation.isError ? (
                    <p className="mt-3 text-sm text-destructive" role="alert">
                      Hiện không thể làm mới thời tiết. Hãy giữ kết quả hiện tại và thử lại.
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          )}
        </div>
      </AnalysisModal>
    </section>
  );
}
