'use client';

import { ChevronLeft, House, ListPlus, MapPin, Minus, MoveDown, MoveUp, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Control,
  FieldArrayWithId,
  FieldErrors,
  FieldPath,
  UseFieldArrayAppend,
  UseFieldArrayMove,
  UseFieldArrayPrepend,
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

type RoutePointValues = FlightPlanFormValues['waypoints'][number];
type RouteField = FieldArrayWithId<FlightPlanFormValues, 'waypoints', 'id'>;
type InteractionMode = 'ADD_WAYPOINT' | 'SET_HOME' | null;
type RouteEditorProps = Readonly<{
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
  isWaypointPanelOpen: boolean;
  maximumSpeedMps: number | undefined;
  flightPlanId?: string;
  focusTimelineKey?: string;
  routeVersion?: number;
  move: UseFieldArrayMove;
  onAnalysisOpenChange(open: boolean): void;
  onCreatePoint(type: 'HOME' | 'WAYPOINT', longitude?: number, latitude?: number): RoutePointValues;
  onRetryCalculation(): void;
  onSelectedClientIdChange(clientId: string | null): void;
  onWaypointPanelOpenChange(open: boolean): void;
  register: UseFormRegister<FlightPlanFormValues>;
  prepend: UseFieldArrayPrepend<FlightPlanFormValues, 'waypoints'>;
  remove: UseFieldArrayRemove;
  selectedClientId: string | null;
  setValue: UseFormSetValue<FlightPlanFormValues>;
  speedSource: string | undefined;
}>;

const inputClassName =
  'motion-control h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClassName =
  'motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const routePointFieldIds = [
  'latitude',
  'longitude',
  'altitudeMeters',
  'speedMps',
  'hoverSeconds',
] as const;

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
  isWaypointPanelOpen,
  maximumSpeedMps,
  flightPlanId,
  focusTimelineKey,
  routeVersion,
  move,
  onAnalysisOpenChange,
  onCreatePoint,
  onRetryCalculation,
  onSelectedClientIdChange,
  onWaypointPanelOpenChange,
  prepend,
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
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const actionRefs = useRef(new Map<string, HTMLButtonElement>());
  const panelCloseRef = useRef<HTMLButtonElement | null>(null);
  const panelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const pendingFieldFocusRef = useRef<Readonly<{
    clientId: string;
    field: 'altitudeMeters' | 'hoverSeconds' | 'latitude' | 'longitude' | 'speedMps';
  }> | null>(null);
  const focusPanelCloseRef = useRef(false);
  const restorePanelTriggerFocusRef = useRef(false);
  const waypointValidationSignatureRef = useRef<string | null>(null);
  const pendingSelectionRef = useRef<string | null>(null);
  const submissionLockRef = useRef(false);
  const retryLockRef = useRef(false);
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

  const openWaypointPanel = useCallback(
    (focusClose = false): void => {
      focusPanelCloseRef.current = focusClose;
      onWaypointPanelOpenChange(true);
    },
    [onWaypointPanelOpenChange],
  );

  const closeWaypointPanel = useCallback((): void => {
    restorePanelTriggerFocusRef.current = true;
    onWaypointPanelOpenChange(false);
  }, [onWaypointPanelOpenChange]);

  useEffect(() => {
    if (!isWaypointPanelOpen || selectedClientId === null) return;
    cardRefs.current.get(selectedClientId)?.scrollIntoView?.({ block: 'nearest' });
  }, [fields, isWaypointPanelOpen, selectedClientId]);

  useEffect(() => {
    if (!isWaypointPanelOpen || !focusPanelCloseRef.current) return;
    panelCloseRef.current?.focus({ preventScroll: true });
    focusPanelCloseRef.current = false;
  }, [isWaypointPanelOpen]);

  useEffect(() => {
    if (isWaypointPanelOpen || !restorePanelTriggerFocusRef.current) return;
    panelTriggerRef.current?.focus({ preventScroll: true });
    restorePanelTriggerFocusRef.current = false;
  }, [isWaypointPanelOpen]);

  useEffect(() => {
    if (selectedClientId === null) return;
    if (points.some((point) => point.clientId === selectedClientId)) {
      if (pendingSelectionRef.current === selectedClientId) pendingSelectionRef.current = null;
      return;
    }
    if (pendingSelectionRef.current === selectedClientId) return;
    onSelectedClientIdChange(null);
  }, [onSelectedClientIdChange, points, selectedClientId]);

  useEffect(() => {
    const pendingFocus = pendingFieldFocusRef.current;
    if (!isWaypointPanelOpen || pendingFocus === null) return;
    const index = points.findIndex((point) => point.clientId === pendingFocus.clientId);
    if (index < 0) return;
    document.getElementById(`waypoints.${index}.${pendingFocus.field}`)?.focus({
      preventScroll: false,
    });
    pendingFieldFocusRef.current = null;
  }, [fields, isWaypointPanelOpen, points]);

  const firstInvalidPoint = points
    .map((point, index) => {
      const pointErrors = errors.waypoints?.[index];
      const field = routePointFieldIds.find(
        (candidate) => typeof pointErrors?.[candidate]?.message === 'string',
      );
      const message = field === undefined ? undefined : pointErrors?.[field]?.message;
      return field === undefined || typeof message !== 'string'
        ? null
        : { clientId: point.clientId, field, index, message };
    })
    .find((candidate) => candidate !== null);
  const waypointValidationSignature =
    firstInvalidPoint === undefined
      ? typeof errors.waypoints?.message === 'string'
        ? `root:${errors.waypoints.message}`
        : null
      : `${firstInvalidPoint.clientId}:${firstInvalidPoint.field}:${firstInvalidPoint.message}`;

  useEffect(() => {
    if (waypointValidationSignature === null) {
      waypointValidationSignatureRef.current = null;
      return;
    }
    if (waypointValidationSignatureRef.current === waypointValidationSignature) return;
    waypointValidationSignatureRef.current = waypointValidationSignature;
    if (firstInvalidPoint !== undefined) {
      onSelectedClientIdChange(firstInvalidPoint.clientId);
      pendingFieldFocusRef.current = {
        clientId: firstInvalidPoint.clientId,
        field: firstInvalidPoint.field,
      };
    }
    openWaypointPanel();
  }, [firstInvalidPoint, onSelectedClientIdChange, openWaypointPanel, waypointValidationSignature]);

  useEffect(() => {
    const action = focusActionRef.current;
    if (action === null) return;
    actionRefs.current.get(action)?.focus({ preventScroll: true });
    focusActionRef.current = null;
  }, [points]);

  const selectPoint = (clientId: string): void => {
    onSelectedClientIdChange(clientId);
    openWaypointPanel();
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
    openWaypointPanel();
  };

  const addWaypoint = (longitude?: number, latitude?: number, focusLatitude = false): void => {
    const point = onCreatePoint('WAYPOINT', longitude, latitude);
    pendingSelectionRef.current = point.clientId;
    append(point, { shouldFocus: false });
    onSelectedClientIdChange(point.clientId);
    if (focusLatitude) {
      pendingFieldFocusRef.current = { clientId: point.clientId, field: 'latitude' };
    }
    openWaypointPanel();
    setInteractionMode(null);
    setAnnouncement(`Đã thêm điểm hành trình ${points.length}.`);
  };

  const removeWaypoint = (index: number): void => {
    const removed = points[index];
    const nextPoint = points[index + 1] ?? points[index - 1] ?? null;
    if (removed === undefined) return;
    remove(index);
    onSelectedClientIdChange(nextPoint?.clientId ?? null);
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
      const home = points.find((point) => point.type === 'HOME');
      if (home === undefined) {
        const createdHome = onCreatePoint('HOME', longitude, latitude);
        pendingSelectionRef.current = createdHome.clientId;
        prepend(createdHome, { shouldFocus: false });
        onSelectedClientIdChange(createdHome.clientId);
        openWaypointPanel();
        setAnnouncement('Đã đặt điểm xuất phát.');
      } else {
        updateCoordinates(home.clientId, longitude, latitude);
      }
      setInteractionMode(null);
      return;
    }
    if (interactionMode === 'ADD_WAYPOINT') addWaypoint(longitude, latitude);
  };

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
            onClick={(event) => addWaypoint(undefined, undefined, event.detail === 0)}
            type="button"
          >
            <ListPlus aria-hidden="true" className="size-4" />
            Nhập tọa độ thủ công
          </button>
        </div>
      </div>
      <div
        className="route-map-workspace relative min-w-0 overflow-hidden"
        data-inspector-open={isWaypointPanelOpen}
        data-testid="route-map-workspace"
      >
        <section className="min-w-0" data-testid="route-map-surface">
          <LazyRouteMap
            fitInitialRoute={fitInitialRoute}
            inspectorOpen={isWaypointPanelOpen}
            interactionMode={isSaving ? null : interactionMode}
            isEditable={!isSaving}
            layoutVersion={0}
            onMapClick={handleMapClick}
            onPointDragEnd={updateCoordinates}
            onClearRestrictedZoneSelection={() => {
              setSelectedRestrictedZoneId(null);
              setSelectedRestrictedZoneFindingKey(null);
            }}
            onSelectPoint={selectPoint}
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
        {isWaypointPanelOpen ? null : (
          <button
            aria-controls="route-point-inspector"
            aria-expanded="false"
            aria-label={`Mở bảng điểm hành trình, hiện có ${points.length} điểm lộ trình`}
            className="motion-control absolute bottom-3 left-1/2 z-20 inline-flex min-h-11 max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center justify-center gap-2 rounded-md border bg-background/95 px-3 text-sm font-medium shadow-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:bottom-auto lg:left-auto lg:right-0 lg:top-1/2 lg:max-w-none lg:-translate-y-1/2 lg:translate-x-0 lg:rounded-l-md lg:rounded-r-none lg:border-r-0"
            onClick={(event) => openWaypointPanel(event.detail === 0)}
            ref={panelTriggerRef}
            type="button"
          >
            <ListPlus aria-hidden="true" className="size-4" />
            <span>Điểm hành trình · {points.length}</span>
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
        )}
        <aside
          aria-hidden={isWaypointPanelOpen ? undefined : true}
          aria-labelledby="route-point-inspector-title"
          className={`route-point-inspector absolute inset-x-0 bottom-0 z-20 flex max-h-[min(78%,32rem)] min-h-0 flex-col border-t bg-card shadow-xl lg:inset-y-0 lg:left-auto lg:w-[clamp(22.5rem,34vw,27.5rem)] lg:max-h-none lg:border-l lg:border-t-0 ${
            isWaypointPanelOpen
              ? 'translate-y-0 lg:translate-x-0'
              : 'pointer-events-none translate-y-full lg:translate-x-full lg:translate-y-0'
          }`}
          id="route-point-inspector"
          inert={isWaypointPanelOpen ? undefined : true}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            closeWaypointPanel();
          }}
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b bg-card p-4">
            <div className="min-w-0">
              <h3 className="font-semibold" id="route-point-inspector-title">
                Điểm hành trình
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {points.some((point) => point.type === 'HOME')
                  ? '1 điểm xuất phát'
                  : 'Chưa có điểm xuất phát'}
                {' · '}
                {points.filter((point) => point.type === 'WAYPOINT').length} điểm hành trình
              </p>
              <FieldError id="flight-plan-waypoints-error" message={errors.waypoints?.message} />
            </div>
            <button
              aria-label="Đóng bảng điểm hành trình"
              className="motion-action inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={closeWaypointPanel}
              ref={panelCloseRef}
              type="button"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
            {fields.length === 0 ? (
              <div className="space-y-2 border border-dashed p-4 text-sm">
                <p className="font-medium">Chưa có điểm lộ trình</p>
                <p className="text-muted-foreground">
                  Đặt điểm xuất phát hoặc thêm điểm hành trình trên bản đồ để bắt đầu.
                </p>
              </div>
            ) : (
              <ol aria-label="Danh sách điểm lộ trình" className="space-y-3">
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
                    {
                      id: 'altitudeMeters',
                      label: 'Độ cao (m)',
                      max: 10_000,
                      min: 0,
                      step: '0.001',
                    },
                    {
                      id: 'speedMps',
                      label: 'Tốc độ (m/s)',
                      max: maximumSpeedMps,
                      min: 0.001,
                      step: '0.001',
                    },
                    {
                      id: 'hoverSeconds',
                      label: 'Bay treo (giây)',
                      max: 86_400,
                      min: 0,
                      step: '0.01',
                    },
                  ];

                  return (
                    <li
                      className="space-y-3"
                      key={field.id}
                      ref={(element) => {
                        if (element === null) cardRefs.current.delete(point.clientId);
                        else cardRefs.current.set(point.clientId, element);
                      }}
                    >
                      <button
                        aria-current={selected ? 'true' : undefined}
                        className={
                          selected
                            ? 'motion-status flex min-h-11 w-full items-start gap-3 border-2 border-primary bg-primary/5 p-3 text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                            : 'motion-status flex min-h-11 w-full items-start gap-3 border p-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                        }
                        onClick={() => selectPoint(point.clientId)}
                        type="button"
                      >
                        {point.type === 'HOME' ? (
                          <House aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        ) : (
                          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                            <span>{label}</span>
                            {selected ? <span className="text-xs font-normal">Đã chọn</span> : null}
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
                              ? `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`
                              : 'Tọa độ chưa hợp lệ'}
                            {' · '}
                            {Number.isFinite(point.altitudeMeters)
                              ? `${point.altitudeMeters} m`
                              : 'Độ cao chưa hợp lệ'}
                          </span>
                        </span>
                      </button>
                      {selected ? (
                        <fieldset
                          aria-label={`Chi tiết ${label}`}
                          className="motion-state-enter border bg-background p-4"
                          onFocus={() => onSelectedClientIdChange(point.clientId)}
                        >
                          <legend className="px-1 text-sm font-semibold">Chỉnh sửa {label}</legend>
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
                          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                            {fieldDefinitions.map((definition) => {
                              const path =
                                `waypoints.${index}.${definition.id}` as FieldPath<FlightPlanFormValues>;
                              const speedLimitError =
                                definition.id === 'speedMps' &&
                                maximumSpeedMps !== undefined &&
                                point.speedMps > maximumSpeedMps
                                  ? `Tốc độ không được vượt quá ${maximumSpeedMps} m/s.`
                                  : undefined;
                              const error =
                                speedLimitError ?? pointErrors?.[definition.id]?.message;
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
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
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
