import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, useState, type ReactNode } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { RouteEditor } from '@web/features/flight-plans/components/route-editor';
import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import type * as AnalysisApiModule from '@web/features/flight-plans/api/analysis-api';
import {
  getLatestAnalyses,
  getRestrictedZones,
  retryAnalysis,
  submitAnalysis,
} from '@web/features/flight-plans/api/analysis-api';
import type { RouteCalculation } from '@web/features/flight-plans/types';
import type { FlightPlanFormValues } from '@web/features/flight-plans/validation/flight-plan-schemas';
import { ApiClientError } from '@web/features/auth/api/api-client';
import type * as RestrictedZoneMapApiModule from '@web/features/restricted-zones/api/restricted-zone-map-api';
import {
  getRestrictedZoneMap,
  type RestrictedZoneMapResponse,
} from '@web/features/restricted-zones/api/restricted-zone-map-api';

const authHarness = vi.hoisted(() => ({ request: vi.fn(), stream: vi.fn() }));

vi.mock('@web/features/flight-plans/components/lazy-route-map', () => ({
  LazyRouteMap: ({
    onMapClick,
    onPointDragEnd,
    onRetryRestrictedZones,
    onSelectPoint,
    onUserLocationResolved,
    onViewportChange,
    points,
    restrictedZoneDataState,
    restrictedZoneDataVersion,
    restrictedZoneScheduledAt,
    restrictedZones,
    searchPreview,
    toolbarActions,
  }: Readonly<{
    onMapClick(longitude: number, latitude: number): void;
    onPointDragEnd(clientId: string, longitude: number, latitude: number): void;
    onRetryRestrictedZones(): void;
    onSelectPoint(clientId: string): void;
    onUserLocationResolved(longitude: number, latitude: number, source: 'AUTO' | 'USER'): string;
    onViewportChange(bounds: { east: number; north: number; south: number; west: number }): void;
    points: readonly FlightPlanFormValues['waypoints'][number][];
    restrictedZoneDataState: string;
    restrictedZoneDataVersion: string;
    restrictedZoneScheduledAt: string | null;
    restrictedZones: readonly unknown[];
    searchPreview?: Readonly<{ id: string; latitude: number; longitude: number }> | null;
    toolbarActions?: ReactNode;
  }>) => (
    <div data-testid="mock-route-map">
      <div data-testid="mock-route-toolbar">{toolbarActions}</div>
      <button onClick={() => onMapClick(108.2, 16.1)} type="button">
        Click map
      </button>
      <button onClick={() => onPointDragEnd('home', 108.3, 16.2)} type="button">
        Drag home marker
      </button>
      <button onClick={() => onUserLocationResolved(106.7, 10.77, 'USER')} type="button">
        Resolve user location
      </button>
      <button onClick={() => onUserLocationResolved(106.8, 10.78, 'AUTO')} type="button">
        Resolve automatic location
      </button>
      <button
        onClick={() =>
          onViewportChange({
            east: 106.91231,
            north: 21.21231,
            south: 20.81239,
            west: 105.61239,
          })
        }
        type="button"
      >
        Report Hanoi viewport
      </button>
      <button
        onClick={() =>
          onViewportChange({
            east: 106.91232,
            north: 21.21232,
            south: 20.81238,
            west: 105.61238,
          })
        }
        type="button"
      >
        Report noisy Hanoi viewport
      </button>
      <button
        onClick={() => onViewportChange({ east: 107.1, north: 21.3, south: 20.9, west: 105.8 })}
        type="button"
      >
        Pan within Hanoi coverage
      </button>
      <button
        onClick={() => onViewportChange({ east: 109, north: 22, south: 20.9, west: 107.5 })}
        type="button"
      >
        Pan outside Hanoi coverage
      </button>
      <button onClick={onRetryRestrictedZones} type="button">
        Retry restricted zones
      </button>
      <output data-testid="restricted-zone-map-state">{restrictedZoneDataState}</output>
      <output data-testid="restricted-zone-map-version">{restrictedZoneDataVersion}</output>
      <output data-testid="restricted-zone-map-count">{restrictedZones.length}</output>
      <output data-testid="restricted-zone-map-time">{restrictedZoneScheduledAt}</output>
      <output data-testid="search-preview">{searchPreview?.id ?? 'none'}</output>
      {points.map((point) => (
        <button key={point.clientId} onClick={() => onSelectPoint(point.clientId)} type="button">
          Select {point.clientId}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('@web/features/restricted-zones/api/restricted-zone-map-api', async (importOriginal) => {
  const original = await importOriginal<typeof RestrictedZoneMapApiModule>();
  return { ...original, getRestrictedZoneMap: vi.fn() };
});

const progressHarness = vi.hoisted(() => ({
  connection: null as 'POLLING' | 'STREAMING' | null,
  state: null as AnalysisState | null,
  trackedAnalysisId: null as string | null,
}));

vi.mock('@web/features/flight-plans/hooks/use-analysis-progress', () => ({
  useAnalysisProgress: (analysisId: string | null) => {
    progressHarness.trackedAnalysisId = analysisId;
    return {
      connection: progressHarness.connection,
      state: progressHarness.state?.analysisId === analysisId ? progressHarness.state : null,
    };
  },
}));

vi.mock('@web/features/flight-plans/api/analysis-api', async (importOriginal) => {
  const original = await importOriginal<typeof AnalysisApiModule>();
  return {
    ...original,
    getAnalysisBattery: vi.fn(async () => ({ timeline: [] })),
    getAnalysisTerrain: vi.fn(async () => ({ samples: [] })),
    getAnalysisWeather: vi.fn(async () => ({ samples: [] })),
    getLatestAnalyses: vi.fn(async () => ({
      currentCompleted: null,
      latestAttempt: null,
      latestCompleted: null,
    })),
    getRestrictedZones: vi.fn(async () => ({ scheduledAt: '2030-01-01', zones: [] })),
    retryAnalysis: vi.fn(async () => ({ id: 'analysis-retry', status: 'QUEUED' as const })),
    submitAnalysis: vi.fn(async () => ({ id: 'analysis-1', status: 'QUEUED' as const })),
  };
});

vi.mock('@web/features/flight-plans/components/restricted-zone-results', () => ({
  RestrictedZoneResults: ({
    error,
    isLoading,
    onRetry,
  }: Readonly<{ error: boolean; isLoading: boolean; onRetry(): void }>) => (
    <section>
      Kết quả khu vực hạn chế
      {isLoading ? <p role="status">Đang tải khu vực hạn chế</p> : null}
      {error ? (
        <button onClick={onRetry} type="button">
          Thử tải lại khu vực hạn chế
        </button>
      ) : null}
    </section>
  ),
}));

vi.mock('@web/features/flight-plans/components/battery-results', () => ({
  BatteryResults: () => <section>Kết quả pin</section>,
}));

vi.mock('@web/features/flight-plans/components/terrain-results', () => ({
  TerrainResults: () => <section>Kết quả địa hình</section>,
}));

vi.mock('@web/features/flight-plans/components/weather-results', () => ({
  WeatherResults: () => <section>Kết quả thời tiết</section>,
}));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request: authHarness.request, stream: authHarness.stream }),
}));

const routeCalculation: RouteCalculation = {
  calculationVersion: 'mvp-v1',
  diagnostics: [],
  kpis: {
    outboundDistanceMeters: 1_000,
    outboundTravelSeconds: 100,
    reserveTimeSeconds: null,
    returnDistanceMeters: 1_000,
    returnSpeedMps: 10,
    returnTravelSeconds: 100,
    segmentCount: 2,
    totalDistanceMeters: 2_000,
    totalHoverSeconds: 30,
    totalMissionSeconds: 230,
    totalTravelSeconds: 200,
    waypointCount: 2,
  },
  routeVersion: 1,
  segments: [],
  timeline: [
    {
      arrivalElapsedSeconds: 0,
      cumulativeDistanceMeters: 0,
      departureElapsedSeconds: 0,
      eventType: 'MISSION_START',
      hoverSeconds: 0,
      point: { altitudeMeters: 10, latitude: 16, longitude: 108, order: 0, type: 'HOME' },
    },
    {
      arrivalElapsedSeconds: 230,
      cumulativeDistanceMeters: 2_000,
      departureElapsedSeconds: 230,
      eventType: 'RETURN_HOME',
      hoverSeconds: 0,
      point: { altitudeMeters: 10, latitude: 16, longitude: 108, order: 0, type: 'HOME' },
    },
  ],
};

function point(
  clientId: string,
  type: 'HOME' | 'WAYPOINT',
): FlightPlanFormValues['waypoints'][number] {
  return {
    altitudeMeters: 10,
    clientId,
    hoverSeconds: 0,
    latitude: 16,
    longitude: 108,
    speedMps: 2,
    type,
  };
}

function analysisState(overrides: Partial<AnalysisState> = {}): AnalysisState {
  return {
    analysisId: 'analysis-1',
    completedAt: null,
    createdAt: '2030-01-01T00:00:00.000Z',
    failure: null,
    flightPlanId: 'plan-1',
    lifecycleVersion: 1,
    outdated: false,
    progressPercent: 25,
    progressStage: 'ROUTE_PREPARATION',
    routeVersion: 1,
    status: 'RUNNING',
    updatedAt: '2030-01-01T00:00:01.000Z',
    ...overrides,
  };
}

function RouteEditorHarness({
  calculation,
  flightPlanId,
  initialWaypoints,
  isRouteDirty = false,
  onEditAnalysisInput,
  onParentSubmit,
  onSaveForAnalysis,
}: Readonly<{
  calculation?: RouteCalculation;
  flightPlanId?: string;
  initialWaypoints?: FlightPlanFormValues['waypoints'];
  isRouteDirty?: boolean;
  onEditAnalysisInput?(section: 'battery' | 'route' | 'time'): void;
  onParentSubmit?(): void;
  onSaveForAnalysis?(): Promise<Readonly<{ flightPlanId: string; routeVersion: number }> | null>;
}> = {}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );
  const form = useForm<FlightPlanFormValues>({
    defaultValues: {
      batteryId: '1',
      name: 'Test plan',
      reservePercent: 20,
      scheduledAt: '2030-01-01T10:00',
      userDroneId: '1',
      waypoints: initialWaypoints ?? [point('home', 'HOME'), point('waypoint-1', 'WAYPOINT')],
    },
    mode: 'onChange',
  });
  const waypoints = useFieldArray({ control: form.control, name: 'waypoints' });
  const [waypointPanelOpen, setWaypointPanelOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  return (
    <QueryClientProvider client={queryClient}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onParentSubmit?.();
        }}
      >
        <RouteEditor
          analysisOpen={analysisOpen}
          append={waypoints.append}
          calculation={calculation}
          calculationError={undefined}
          control={form.control}
          errors={form.formState.errors}
          fields={waypoints.fields}
          fitInitialRoute={false}
          isCalculationLoading={false}
          isCalculationOutdated={false}
          isRouteDirty={isRouteDirty}
          routeComplete={flightPlanId !== undefined}
          isSaving={false}
          isWaypointPanelOpen={waypointPanelOpen}
          maximumSpeedMps={5}
          flightPlanId={flightPlanId}
          move={waypoints.move}
          onAnalysisOpenChange={setAnalysisOpen}
          onCreatePoint={(type, longitude, latitude) => ({
            ...point(`new-${waypoints.fields.length}`, type),
            latitude,
            longitude,
          })}
          onEditAnalysisInput={onEditAnalysisInput ?? (() => undefined)}
          onRetryCalculation={() => undefined}
          onSaveForAnalysis={
            onSaveForAnalysis ??
            (async () => (flightPlanId === undefined ? null : { flightPlanId, routeVersion: 1 }))
          }
          onSelectedClientIdChange={setSelectedClientId}
          onWaypointPanelOpenChange={setWaypointPanelOpen}
          prepend={waypoints.prepend}
          register={form.register}
          remove={waypoints.remove}
          routeVersion={flightPlanId === undefined ? undefined : 1}
          selectedClientId={selectedClientId}
          setValue={form.setValue}
        />
        <output data-testid="route-dirty">{String(form.formState.isDirty)}</output>
        <button
          onClick={() =>
            form.setError('waypoints.1.latitude', { message: 'Vĩ độ của điểm không hợp lệ.' })
          }
          type="button"
        >
          Simulate waypoint validation error
        </button>
        <button onClick={() => waypoints.remove(1)} type="button">
          Simulate point removed by refetch
        </button>
        <button onClick={() => form.setValue('scheduledAt', '2030-01-01T11:00')} type="button">
          Change planned time
        </button>
      </form>
    </QueryClientProvider>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

describe('RouteEditor', () => {
  beforeEach(() => {
    authHarness.request.mockReset();
    authHarness.stream.mockReset();
    progressHarness.connection = null;
    progressHarness.state = null;
    progressHarness.trackedAnalysisId = null;
    vi.mocked(submitAnalysis).mockClear();
    vi.mocked(submitAnalysis).mockResolvedValue({ id: 'analysis-1', status: 'QUEUED' });
    vi.mocked(retryAnalysis).mockClear();
    vi.mocked(retryAnalysis).mockResolvedValue({ id: 'analysis-retry', status: 'QUEUED' });
    vi.mocked(getRestrictedZones).mockReset();
    vi.mocked(getLatestAnalyses).mockReset();
    vi.mocked(getLatestAnalyses).mockResolvedValue({
      currentCompleted: null,
      latestAttempt: null,
      latestCompleted: null,
    });
    vi.mocked(getRestrictedZones).mockResolvedValue({
      analysisId: 'analysis-1',
      provider: { freshness: 'FRESH', state: 'AVAILABLE' },
      scheduledAt: '2030-01-01',
      zones: [],
    });
    vi.mocked(getRestrictedZoneMap).mockReset();
    vi.mocked(getRestrictedZoneMap).mockResolvedValue({
      dataVersion: 'map-v1',
      effectiveAt: '2030-01-01T03:00:00.000Z',
      generatedAt: '2030-01-01T03:00:01.000Z',
      zones: [
        {
          description: 'Published Hanoi zone',
          fetchedAt: '2029-12-31T00:00:00.000Z',
          geometry: {
            coordinates: [
              [
                [
                  [105.8, 21],
                  [106, 21],
                  [106, 21.2],
                  [105.8, 21],
                ],
              ],
            ],
            type: 'MultiPolygon',
          },
          geometryHash: 'a'.repeat(64),
          id: 'SkyRoute Admin:HAN-001:1',
          importedAt: '2029-12-31T00:00:00.000Z',
          name: 'Published Hanoi zone',
          rowVersion: 1,
          severity: 'CRITICAL',
          source: {
            name: 'SkyRoute Admin',
            reference: null,
            version: 1,
            zoneId: 'HAN-001',
          },
          sourceIssuedAt: null,
          type: 'PROHIBITED',
          validity: { from: '2029-01-01T00:00:00.000Z', until: null },
        },
      ],
    });
  });

  it('keeps a searched place as a clean preview until explicit waypoint confirmation', async () => {
    authHarness.request.mockResolvedValue({
      attributions: [],
      items: [
        {
          country: 'Việt Nam',
          district: 'Quận 1',
          displayName: 'Chợ Bến Thành, Thành phố Hồ Chí Minh, Việt Nam',
          id: 'maptiler:poi.ben-thanh',
          latitude: 10.7725,
          locality: 'Thành phố Hồ Chí Minh',
          longitude: 106.6983,
          name: 'Chợ Bến Thành',
          region: null,
          type: 'poi',
        },
      ],
    });
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Tìm địa điểm' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Chợ Bến Thành' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    fireEvent.click(await screen.findByRole('option', { name: /Chợ Bến Thành/ }));

    expect(screen.getByTestId('search-preview')).toHaveTextContent('maptiler:poi.ben-thanh');
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');
    expect(screen.queryByRole('button', { name: 'Select new-2' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình' }));
    expect(screen.getByTestId('search-preview')).toHaveTextContent('none');
    expect(screen.getByRole('button', { name: 'Select new-2' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(10.7725);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(106.6983);
    expect(screen.getByLabelText('Độ cao (m)')).toHaveValue(10);
    expect(screen.getByLabelText('Tốc độ (m/s)')).toHaveValue(2);
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('true');
  });

  it('cancels a searched place preview without changing route state', async () => {
    authHarness.request.mockResolvedValue({
      attributions: [],
      items: [
        {
          country: null,
          displayName: 'Đà Nẵng',
          id: 'maptiler:place.danang',
          latitude: 16.0544,
          locality: 'Đà Nẵng',
          longitude: 108.2022,
          name: 'Đà Nẵng',
          region: null,
          type: 'place',
        },
      ],
    });
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Tìm địa điểm' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Đà Nẵng' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    fireEvent.click(await screen.findByRole('option', { name: /Đà Nẵng/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(screen.getByTestId('search-preview')).toHaveTextContent('none');
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');
    expect(screen.queryByRole('button', { name: 'Select new-2' })).toBeNull();
  });

  it('closes an open waypoint inspector when a new search result enters preview', async () => {
    authHarness.request.mockResolvedValue({
      attributions: [],
      items: [
        {
          country: 'Việt Nam',
          district: 'Quận 1',
          displayName: 'Hải đăng Vũng Tàu, Việt Nam',
          id: 'maptiler:poi.lighthouse',
          latitude: 10.333,
          locality: 'Vũng Tàu',
          longitude: 107.076,
          name: 'Hải đăng Vũng Tàu',
          region: null,
          type: 'poi',
        },
      ],
    });
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Select home' }));
    expect(screen.getByRole('complementary', { name: 'Điểm hành trình' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tìm địa điểm' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Hải đăng Vũng Tàu' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    fireEvent.click(await screen.findByRole('option', { name: /Hải đăng Vũng Tàu/ }));
    expect(screen.queryByRole('complementary', { name: 'Điểm hành trình' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Thêm điểm hành trình$/ })).toBeVisible();
  });

  it('loads published zones for the map viewport and planned flight time before analysis', async () => {
    render(<RouteEditorHarness />);

    expect(getRestrictedZoneMap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Report Hanoi viewport' }));

    await waitFor(() => expect(getRestrictedZoneMap).toHaveBeenCalledTimes(1));
    expect(getRestrictedZoneMap).toHaveBeenLastCalledWith(
      expect.any(Function),
      { east: 107.5625, north: 21.4125, south: 20.6122, west: 104.9622 },
      expect.any(String),
      expect.any(AbortSignal),
    );
    await waitFor(() =>
      expect(screen.getByTestId('restricted-zone-map-count')).toHaveTextContent('1'),
    );
    expect(screen.getByTestId('restricted-zone-map-state')).toHaveTextContent('READY');
    expect(screen.getByTestId('restricted-zone-map-time')).not.toHaveTextContent('null');

    fireEvent.click(screen.getByRole('button', { name: 'Report Hanoi viewport' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getRestrictedZoneMap).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Report noisy Hanoi viewport' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getRestrictedZoneMap).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pan within Hanoi coverage' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getRestrictedZoneMap).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Drag home marker' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getRestrictedZoneMap).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Pan outside Hanoi coverage' }));
    await waitFor(() => expect(getRestrictedZoneMap).toHaveBeenCalledTimes(2));
    expect(getRestrictedZoneMap).toHaveBeenLastCalledWith(
      expect.any(Function),
      { east: 109.75, north: 22.55, south: 20.3499, west: 106.75 },
      expect.any(String),
      expect.any(AbortSignal),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Change planned time' }));
    await waitFor(() => expect(getRestrictedZoneMap).toHaveBeenCalledTimes(3));
    expect(vi.mocked(getRestrictedZoneMap).mock.calls[2]?.[2]).not.toBe(
      vi.mocked(getRestrictedZoneMap).mock.calls[1]?.[2],
    );
  });

  it('aborts the previous viewport request and ignores its late response', async () => {
    const requestA = deferred<RestrictedZoneMapResponse>();
    const requestB = deferred<RestrictedZoneMapResponse>();
    let signalA: AbortSignal | undefined;
    vi.mocked(getRestrictedZoneMap)
      .mockImplementationOnce((_request, _bounds, _effectiveAt, signal) => {
        signalA = signal;
        return requestA.promise;
      })
      .mockImplementationOnce(() => requestB.promise);
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Report Hanoi viewport' }));
    await waitFor(() => expect(getRestrictedZoneMap).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Pan outside Hanoi coverage' }));
    await waitFor(() => expect(getRestrictedZoneMap).toHaveBeenCalledTimes(2));
    expect(signalA?.aborted).toBe(true);

    act(() =>
      requestB.resolve({
        dataVersion: 'viewport-b',
        effectiveAt: '2030-01-01T03:00:00.000Z',
        generatedAt: '2030-01-01T03:00:01.000Z',
        zones: [],
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('restricted-zone-map-state')).toHaveTextContent('EMPTY'),
    );

    act(() =>
      requestA.resolve({
        dataVersion: 'viewport-a-stale',
        effectiveAt: '2030-01-01T03:00:00.000Z',
        generatedAt: '2030-01-01T03:00:02.000Z',
        zones: [
          {
            description: null,
            fetchedAt: '2029-12-31T00:00:00.000Z',
            geometry: {
              coordinates: [
                [
                  [
                    [105.8, 21],
                    [106, 21],
                    [106, 21.2],
                    [105.8, 21],
                  ],
                ],
              ],
              type: 'MultiPolygon',
            },
            geometryHash: 'b'.repeat(64),
            id: 'stale-zone',
            importedAt: '2029-12-31T00:00:00.000Z',
            name: 'Stale zone',
            rowVersion: 1,
            severity: 'WARNING',
            source: { name: 'Verifier', reference: null, version: 1, zoneId: 'stale-zone' },
            sourceIssuedAt: null,
            type: 'WARNING',
            validity: { from: '2029-01-01T00:00:00.000Z', until: null },
          },
        ],
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByTestId('restricted-zone-map-count')).toHaveTextContent('0');
    expect(screen.getByTestId('restricted-zone-map-state')).toHaveTextContent('EMPTY');
  });

  it('keeps the last successful polygons when a background viewport update fails', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Report Hanoi viewport' }));
    await waitFor(() =>
      expect(screen.getByTestId('restricted-zone-map-count')).toHaveTextContent('1'),
    );
    vi.mocked(getRestrictedZoneMap).mockRejectedValue(
      new ApiClientError('Unavailable', {
        code: 'RESTRICTED_ZONE_MAP_UNAVAILABLE',
        correlationId: 'test-correlation',
        status: 401,
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Pan outside Hanoi coverage' }));
    await waitFor(() =>
      expect(screen.getByTestId('restricted-zone-map-state')).toHaveTextContent('ERROR'),
    );
    expect(screen.getByTestId('restricted-zone-map-count')).toHaveTextContent('1');
  });

  it('keeps a full-width map mounted while the responsive inspector opens and closes', () => {
    render(<RouteEditorHarness />);

    const workspace = screen.getByTestId('route-map-workspace');
    const map = screen.getByTestId('mock-route-map');
    const trigger = screen.getByRole('button', {
      name: 'Mở bảng điểm hành trình, hiện có 2 điểm lộ trình',
    });

    expect(workspace).toHaveClass('relative', 'overflow-hidden');
    expect(workspace).not.toHaveClass('grid');
    expect(screen.getByTestId('route-map-surface')).toContainElement(map);
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');

    fireEvent.click(trigger);
    const inspector = screen.getByRole('complementary', { name: 'Điểm hành trình' });
    expect(inspector).toHaveClass(
      'absolute',
      'bottom-0',
      'lg:inset-y-0',
      'lg:w-[clamp(22.5rem,34vw,27.5rem)]',
      'translate-y-0',
      'lg:translate-x-0',
    );
    expect(screen.queryByRole('button', { name: /Mở bảng điểm hành trình/ })).toBeNull();
    expect(screen.getByTestId('mock-route-map')).toBe(map);
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng điểm hành trình' }));
    const restoredTrigger = screen.getByRole('button', { name: /Mở bảng điểm hành trình/ });
    expect(restoredTrigger).toHaveFocus();
    expect(screen.getByTestId('mock-route-map')).toBe(map);
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');

    fireEvent.click(restoredTrigger);
    fireEvent.keyDown(inspector, { key: 'Escape' });
    expect(screen.getByRole('button', { name: /Mở bảng điểm hành trình/ })).toHaveFocus();
  });

  it('opens and selects the explicit point for HOME, map add, manual add, drag, and marker actions', () => {
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Select home' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn lại trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    expect(
      screen.getByRole('alertdialog', { name: 'Thay đổi điểm xuất phát?' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thay điểm xuất phát' }));
    expect(screen.getByRole('group', { name: 'Chi tiết Điểm xuất phát' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16.1);

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng điểm hành trình' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select waypoint-1' }));
    expect(screen.getByRole('group', { name: 'Chi tiết Điểm hành trình 1' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng điểm hành trình' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    expect(screen.getByRole('group', { name: 'Chi tiết Điểm hành trình 2' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng điểm hành trình' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' }));
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.3' } });
    fireEvent.change(screen.getByLabelText('Kinh độ'), { target: { value: '108.3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm' }));
    expect(screen.getByRole('group', { name: 'Chi tiết Điểm hành trình 3' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng điểm hành trình' }));
    fireEvent.click(screen.getByRole('button', { name: 'Drag home marker' }));
    expect(screen.getByRole('group', { name: 'Chi tiết Điểm xuất phát' })).toBeInTheDocument();
  });

  it('creates and selects HOME when an incomplete persisted draft has no route points', () => {
    render(<RouteEditorHarness initialWaypoints={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Chọn điểm xuất phát trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));

    expect(screen.getByRole('group', { name: 'Chi tiết Điểm xuất phát' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16.1);
    expect(screen.getByRole('button', { name: 'Select new-0' })).toBeInTheDocument();
    expect(screen.getByText('Đã đặt điểm xuất phát.')).toBeInTheDocument();
  });

  it('uses a resolved user location as a dirty local HOME without submitting the parent form', () => {
    const onParentSubmit = vi.fn();
    render(<RouteEditorHarness initialWaypoints={[]} onParentSubmit={onParentSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Resolve user location' }));

    expect(screen.getByRole('group', { name: 'Chi tiết Điểm xuất phát' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(10.77);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(106.7);
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('true');
    expect(screen.getByText('Đã dùng vị trí hiện tại làm điểm xuất phát.')).toBeInTheDocument();
    expect(onParentSubmit).not.toHaveBeenCalled();
  });

  it('requires confirmation before replacing an existing HOME with the user location', () => {
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Resolve user location' }));
    expect(
      screen.getByRole('alertdialog', { name: 'Thay đổi điểm xuất phát?' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select home' }));
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16);

    fireEvent.click(screen.getByRole('button', { name: 'Resolve user location' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thay điểm xuất phát' }));
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(10.77);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(106.7);
  });

  it('preserves a HOME placed while an automatic location request is pending', () => {
    render(<RouteEditorHarness initialWaypoints={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Chọn điểm xuất phát trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Resolve automatic location' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16.1);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(108.2);
  });

  it('keeps a blank manual HOME outside route state until valid coordinates are confirmed', () => {
    render(<RouteEditorHarness initialWaypoints={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' }));

    expect(screen.getByRole('group', { name: 'Nhập điểm xuất phát' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(null);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(null);
    expect(screen.getByLabelText('Vĩ độ')).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Select new-0' })).not.toBeInTheDocument();
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');

    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm' }));
    expect(screen.getByText('Nhập vĩ độ.')).toBeInTheDocument();
    expect(screen.getByText('Nhập kinh độ.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select new-0' })).not.toBeInTheDocument();
  });

  it('cancels a manual waypoint draft without changing the route or dirty state', () => {
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' }));
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    expect(screen.queryByRole('group', { name: 'Nhập điểm hành trình' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select new-2' })).not.toBeInTheDocument();
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');
  });

  it('opens the shared route guide dialog and returns focus without changing the draft', async () => {
    render(<RouteEditorHarness />);
    const guideTrigger = screen.getByRole('button', { name: 'Hướng dẫn' });

    fireEvent.click(guideTrigger);
    const dialog = screen.getByRole('dialog', { name: 'Hướng dẫn tạo lộ trình' });
    expect(within(dialog).getByText('1. Chọn điểm xuất phát')).toBeInTheDocument();
    expect(within(dialog).getByText('5. Lưu kế hoạch')).toBeInTheDocument();
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Đã hiểu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guideTrigger).toHaveFocus();
    expect(screen.getByTestId('route-dirty')).toHaveTextContent('false');
  });

  it('renders compact summaries, preserves unmounted field values, and clears stale selection', () => {
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: /Mở bảng điểm hành trình/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Điểm xuất phát/ }));
    expect(screen.getAllByRole('spinbutton')).toHaveLength(5);
    fireEvent.change(screen.getByLabelText('Độ cao (m)'), { target: { value: '25' } });

    fireEvent.click(screen.getByRole('button', { name: /^Điểm hành trình 1/ }));
    expect(screen.getAllByRole('spinbutton')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: /^Điểm xuất phát/ }));
    expect(screen.getByLabelText('Độ cao (m)')).toHaveValue(25);

    fireEvent.click(screen.getByRole('button', { name: /^Điểm hành trình 1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Simulate point removed by refetch' }));
    expect(screen.queryByText('Đã chọn')).toBeNull();
    expect(screen.queryByRole('group', { name: /Chi tiết/ })).toBeNull();
  });

  it('opens the inspector and focuses the first invalid selected-point field', async () => {
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Simulate waypoint validation error' }));

    expect(
      await screen.findByRole('group', { name: 'Chi tiết Điểm hành trình 1' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveFocus();
    expect(screen.getByText('Vĩ độ của điểm không hợp lệ.')).toHaveAttribute(
      'id',
      'waypoints.1.latitude-error',
    );
  });

  it('does not reopen a manually closed inspector when the latest-analysis query resolves', async () => {
    let resolveLatest: ((value: Awaited<ReturnType<typeof getLatestAnalyses>>) => void) | undefined;
    vi.mocked(getLatestAnalyses).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLatest = resolve;
        }),
    );
    render(<RouteEditorHarness flightPlanId="plan-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Select waypoint-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng điểm hành trình' }));
    resolveLatest?.({ currentCompleted: null, latestAttempt: null, latestCompleted: null });

    await waitFor(() => expect(getLatestAnalyses).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: /Mở bảng điểm hành trình/ })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Điểm hành trình' })).toBeNull();
  });

  it('adds, moves, removes, and synchronizes route points through the form state', async () => {
    render(<RouteEditorHarness />);

    expect(
      screen.getByRole('button', { name: 'Thêm điểm hành trình trên bản đồ' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' }));
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.3' } });
    fireEvent.change(screen.getByLabelText('Kinh độ'), { target: { value: '108.3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm' }));
    expect(
      screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }));
    fireEvent.click(screen.getByRole('button', { name: /^Điểm hành trình 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa điểm hành trình 2' }));

    fireEvent.click(screen.getByRole('button', { name: 'Select home' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn lại trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thay điểm xuất phát' }));
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16.1);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(108.2);

    fireEvent.click(screen.getByRole('button', { name: 'Drag home marker' }));
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16.2);
    expect(screen.getByLabelText('Kinh độ')).toHaveValue(108.3);

    fireEvent.click(screen.getByRole('button', { name: 'Select new-2' }));
    await waitFor(() => expect(screen.getByText('Đã chọn')).toBeInTheDocument());
  });

  it('shows an inline speed error when the drone limit is exceeded', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Mở bảng điểm hành trình, hiện có 2 điểm lộ trình' }),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Điểm xuất phát/ }));
    fireEvent.change(screen.getByLabelText('Tốc độ (m/s)'), { target: { value: '6' } });
    expect(await screen.findByText('Tốc độ không được vượt quá 5 m/s.')).toBeInTheDocument();
  });

  it('opens an unsaved route in the modal without submitting and preserves editor state', async () => {
    render(<RouteEditorHarness flightPlanId="plan-1" isRouteDirty />);
    fireEvent.click(screen.getByRole('button', { name: 'Select waypoint-1' }));
    expect(await screen.findByText('Đã chọn')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Độ cao (m)'), { target: { value: '25' } });
    expect(screen.getByLabelText('Độ cao (m)')).toHaveValue(25);
    expect(screen.getByText('Đã chọn')).toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Bắt đầu phân tích' });
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Phân tích chuyến bay' });
    expect(dialog).toHaveClass('h-[100dvh]', 'w-screen', 'sm:h-[calc(100dvh-2rem)]');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Lộ trình có thay đổi chưa lưu');
    expect(submitAnalysis).not.toHaveBeenCalled();
    await waitFor(() => expect(document.body).toHaveAttribute('data-scroll-locked', '1'));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng phân tích' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(screen.getByLabelText('Độ cao (m)')).toHaveValue(25);
    expect(screen.getByText('Đã chọn')).toBeInTheDocument();
  });

  it('keeps only a lightweight summary on the page and shows route details in the dialog', async () => {
    render(<RouteEditorHarness calculation={routeCalculation} />);

    expect(screen.getByRole('heading', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tổng quan lộ trình' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu phân tích' }));

    await screen.findByRole('dialog', { name: 'Phân tích chuyến bay' });
    expect(screen.getByRole('heading', { name: 'Tổng quan lộ trình' })).toBeInTheDocument();
    expect(screen.getByLabelText('Chỉ số lộ trình')).toHaveTextContent('2.00 km');
    expect(screen.getByRole('list', { name: 'Các mốc lộ trình' })).toBeInTheDocument();
    expect(submitAnalysis).not.toHaveBeenCalled();
  });

  it('submits once, closes a running view without cancellation, and reopens without resubmission', async () => {
    const view = render(
      <RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />,
    );

    const initialTrigger = screen.getByRole('button', { name: 'Bắt đầu phân tích' });
    fireEvent.click(initialTrigger);
    await waitFor(() => expect(submitAnalysis).toHaveBeenCalledOnce());
    progressHarness.state = analysisState();
    view.rerender(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng phân tích' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Xem tiến độ' }));
    await screen.findByRole('dialog', { name: 'Phân tích chuyến bay' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    expect(submitAnalysis).toHaveBeenCalledOnce();
  });

  it('hydrates the latest analysis after a page refresh without opening or submitting', async () => {
    const completed = analysisState({
      completedAt: '2030-01-01T00:01:00.000Z',
      progressPercent: 100,
      progressStage: 'COMPLETED',
      status: 'COMPLETED',
    });
    vi.mocked(getLatestAnalyses).mockResolvedValue({
      currentCompleted: completed,
      latestAttempt: completed,
      latestCompleted: completed,
    });

    render(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);

    const viewResult = await screen.findByRole('button', { name: 'Xem kết quả' });
    expect(getLatestAnalyses).toHaveBeenCalledWith(expect.any(Function), 'plan-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitAnalysis).not.toHaveBeenCalled();

    fireEvent.click(viewResult);
    expect(await screen.findByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    expect(submitAnalysis).not.toHaveBeenCalled();
  });

  it('does not let a delayed hydration response replace a newly submitted analysis', async () => {
    let resolveLatest: ((value: Awaited<ReturnType<typeof getLatestAnalyses>>) => void) | undefined;
    vi.mocked(getLatestAnalyses).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLatest = resolve;
        }),
    );
    render(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu phân tích' }));
    await waitFor(() => expect(submitAnalysis).toHaveBeenCalledOnce());
    await waitFor(() => expect(progressHarness.trackedAnalysisId).toBe('analysis-1'));

    const oldCompleted = analysisState({ analysisId: 'analysis-old', status: 'COMPLETED' });
    resolveLatest?.({
      currentCompleted: oldCompleted,
      latestAttempt: oldCompleted,
      latestCompleted: oldCompleted,
    });

    await waitFor(() => expect(getLatestAnalyses).toHaveBeenCalledOnce());
    expect(progressHarness.trackedAnalysisId).toBe('analysis-1');
  });

  it('locks rapid start interactions to one analysis submission', async () => {
    render(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);

    const trigger = screen.getByRole('button', { name: 'Bắt đầu phân tích' });
    fireEvent.click(trigger);
    fireEvent.click(trigger);

    await waitFor(() => expect(submitAnalysis).toHaveBeenCalledOnce());
  });

  it('creates one new retry attempt and switches progress to its analysis id', async () => {
    const failed = analysisState({
      analysisId: 'analysis-failed',
      failure: {
        code: 'WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE',
        message: 'internal detail',
        retryable: true,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressPercent: 100,
      progressStage: 'FAILED',
      retryable: true,
      status: 'FAILED',
    });
    vi.mocked(getLatestAnalyses).mockResolvedValue({
      currentCompleted: null,
      latestAttempt: failed,
      latestCompleted: null,
    });
    progressHarness.state = failed;
    render(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Xem kết quả' }));
    const dialog = await screen.findByRole('dialog', { name: 'Phân tích chuyến bay' });
    const retryButtons = within(dialog).getAllByRole('button', { name: 'Phân tích lại' });
    fireEvent.click(retryButtons[0]);
    fireEvent.click(retryButtons[1]);

    await waitFor(() => expect(retryAnalysis).toHaveBeenCalledOnce());
    expect(retryAnalysis).toHaveBeenCalledWith(expect.any(Function), 'analysis-failed');
    await waitFor(() => expect(progressHarness.trackedAnalysisId).toBe('analysis-retry'));
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
  });

  it('closes the modal and routes a coverage failure to the route editor', async () => {
    const onEditAnalysisInput = vi.fn();
    const failed = analysisState({
      analysisId: 'analysis-route-failed',
      failure: {
        code: 'WEATHER_ROUTE_COVERAGE_INCOMPLETE',
        message: 'internal detail',
        retryable: false,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressPercent: 100,
      progressStage: 'FAILED',
      status: 'FAILED',
    });
    vi.mocked(getLatestAnalyses).mockResolvedValue({
      currentCompleted: null,
      latestAttempt: failed,
      latestCompleted: null,
    });
    progressHarness.state = failed;
    render(
      <RouteEditorHarness
        calculation={routeCalculation}
        flightPlanId="plan-1"
        onEditAnalysisInput={onEditAnalysisInput}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Xem kết quả' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Chỉnh sửa lộ trình' }))[0]);

    expect(onEditAnalysisInput).toHaveBeenCalledWith('route');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(retryAnalysis).not.toHaveBeenCalled();
  });

  it('awaits a dirty-plan save before submitting the canonical route version', async () => {
    const calls: string[] = [];
    const failed = analysisState({
      analysisId: 'analysis-old',
      failure: {
        code: 'WEATHER_ROUTE_COVERAGE_INCOMPLETE',
        message: 'internal detail',
        retryable: false,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressPercent: 100,
      progressStage: 'FAILED',
      status: 'FAILED',
    });
    vi.mocked(getLatestAnalyses).mockResolvedValue({
      currentCompleted: null,
      latestAttempt: failed,
      latestCompleted: null,
    });
    progressHarness.state = failed;
    vi.mocked(submitAnalysis).mockImplementation(async (_request, _planId, routeVersion) => {
      calls.push(`analyze:${routeVersion}`);
      return { id: 'analysis-new', status: 'QUEUED' };
    });
    render(
      <RouteEditorHarness
        calculation={routeCalculation}
        flightPlanId="plan-1"
        isRouteDirty
        onSaveForAnalysis={async () => {
          calls.push('save');
          return { flightPlanId: 'plan-1', routeVersion: 2 };
        }}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Xem kết quả' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Lưu và phân tích lại' }))[0]);

    await waitFor(() => expect(calls).toEqual(['save', 'analyze:2']));
    expect(retryAnalysis).not.toHaveBeenCalled();
    expect(progressHarness.trackedAnalysisId).toBe('analysis-new');
  });

  it('does not submit a new analysis when saving dirty input fails', async () => {
    const failed = analysisState({
      analysisId: 'analysis-old',
      failure: {
        code: 'WEATHER_ROUTE_COVERAGE_INCOMPLETE',
        message: 'internal detail',
        retryable: false,
        stage: 'WEATHER_DATA_COLLECTION',
      },
      progressPercent: 100,
      progressStage: 'FAILED',
      status: 'FAILED',
    });
    vi.mocked(getLatestAnalyses).mockResolvedValue({
      currentCompleted: null,
      latestAttempt: failed,
      latestCompleted: null,
    });
    progressHarness.state = failed;
    render(
      <RouteEditorHarness
        calculation={routeCalculation}
        flightPlanId="plan-1"
        isRouteDirty
        onSaveForAnalysis={async () => {
          throw new Error('save failed');
        }}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Xem kết quả' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Lưu và phân tích lại' }))[0]);

    expect(await screen.findByText('Không thể bắt đầu phân tích')).toBeInTheDocument();
    expect(submitAnalysis).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
  });

  it('renders completed analysis details and the full report action', async () => {
    const onParentSubmit = vi.fn();
    const view = render(
      <StrictMode>
        <RouteEditorHarness
          calculation={routeCalculation}
          flightPlanId="plan-1"
          onParentSubmit={onParentSubmit}
        />
      </StrictMode>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu phân tích' }));
    await waitFor(() => expect(submitAnalysis).toHaveBeenCalledOnce());
    progressHarness.state = analysisState({
      completedAt: '2030-01-01T00:01:00.000Z',
      lifecycleVersion: 2,
      progressPercent: 100,
      progressStage: 'COMPLETED',
      status: 'COMPLETED',
      updatedAt: '2030-01-01T00:01:00.000Z',
    });
    view.rerender(
      <StrictMode>
        <RouteEditorHarness
          calculation={routeCalculation}
          flightPlanId="plan-1"
          onParentSubmit={onParentSubmit}
        />
      </StrictMode>,
    );

    const detailsHeading = await screen.findByRole('heading', {
      name: 'Kết quả phân tích chi tiết',
    });
    const timelineHeading = screen.getByRole('heading', { name: 'Dòng thời gian lộ trình' });
    expect(
      timelineHeading.compareDocumentPosition(detailsHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Kết quả khu vực hạn chế')).toBeInTheDocument();
    expect(screen.getByText('Kết quả pin')).toBeInTheDocument();
    expect(screen.getByText('Kết quả địa hình')).toBeInTheDocument();
    expect(screen.getByText('Kết quả thời tiết')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem báo cáo đầy đủ' })).toHaveAttribute(
      'href',
      '/flight-plans/plan-1/report',
    );
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng phân tích' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    for (let cycle = 0; cycle < 2; cycle += 1) {
      const viewResult = screen.getByRole('button', { name: 'Xem kết quả' });
      expect(viewResult).toHaveAttribute('type', 'button');
      fireEvent.click(viewResult);
      const dialog = await screen.findByRole('dialog', { name: 'Phân tích chuyến bay' });
      await waitFor(() => expect(dialog).toBeInTheDocument());
      expect(within(dialog).getByRole('heading', { name: 'Phân tích chuyến bay' })).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng phân tích' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }

    expect(onParentSubmit).not.toHaveBeenCalled();
    expect(submitAnalysis).toHaveBeenCalledOnce();
  });

  it('keeps running, failed, and outdated analysis views open across status rerenders', async () => {
    const view = render(
      <RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu phân tích' }));
    await waitFor(() => expect(submitAnalysis).toHaveBeenCalledOnce());

    progressHarness.state = analysisState();
    view.rerender(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');

    progressHarness.state = analysisState({
      failure: {
        code: 'ANALYSIS_FAILED',
        message: 'Internal detail must not be rendered',
        retryable: false,
        stage: 'WEATHER_EVALUATION',
      },
      lifecycleVersion: 2,
      progressPercent: 100,
      progressStage: 'FAILED',
      status: 'FAILED',
    });
    view.rerender(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);
    expect(await screen.findByText('Phân tích chưa hoàn tất')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    expect(screen.queryByText('Internal detail must not be rendered')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng phân tích' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Xem kết quả' }));
    expect(await screen.findByText('Phân tích chưa hoàn tất')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    expect(submitAnalysis).toHaveBeenCalledOnce();

    progressHarness.state = analysisState({
      completedAt: '2030-01-01T00:01:00.000Z',
      lifecycleVersion: 3,
      outdated: true,
      progressPercent: 100,
      progressStage: 'COMPLETED',
      status: 'COMPLETED',
    });
    view.rerender(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);
    expect(
      await screen.findByText(/Kết quả này được tạo từ phiên bản lộ trình/),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    expect(submitAnalysis).toHaveBeenCalledOnce();
  });

  it('keeps the completed modal mounted through result query loading, error, and retry', async () => {
    let rejectRestrictedZones: ((reason: unknown) => void) | undefined;
    vi.mocked(getRestrictedZones).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRestrictedZones = reject;
        }),
    );
    const view = render(
      <RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu phân tích' }));
    await waitFor(() => expect(submitAnalysis).toHaveBeenCalledOnce());
    progressHarness.state = analysisState({
      completedAt: '2030-01-01T00:01:00.000Z',
      progressPercent: 100,
      progressStage: 'COMPLETED',
      status: 'COMPLETED',
    });
    view.rerender(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);

    expect(await screen.findByText('Đang tải khu vực hạn chế')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    rejectRestrictedZones?.(
      new ApiClientError('Internal response', {
        code: 'INVALID_ACCESS_TOKEN',
        correlationId: 'test-correlation-id',
        status: 401,
      }),
    );
    const retryButton = await screen.findByRole('button', {
      name: 'Thử tải lại khu vực hạn chế',
    });
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
    fireEvent.click(retryButton);
    await waitFor(() => expect(getRestrictedZones).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Thử tải lại khu vực hạn chế' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'Phân tích chuyến bay' })).toBeInTheDocument();
  });

  it('announces reordering and keeps focus on an available action for the moved waypoint', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' }));
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.3' } });
    fireEvent.change(screen.getByLabelText('Kinh độ'), { target: { value: '108.3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }));

    expect(await screen.findByText('Đã di chuyển điểm hành trình 2 lên.')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Di chuyển điểm hành trình 1 xuống' }),
      ).toHaveFocus(),
    );
    expect(screen.getByText('Đã chọn')).toBeInTheDocument();
  });
});
