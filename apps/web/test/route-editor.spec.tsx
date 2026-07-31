import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { RouteEditor } from '@web/features/flight-plans/components/route-editor';
import type { RouteCalculation } from '@web/features/flight-plans/types';
import type { FlightPlanFormValues } from '@web/features/flight-plans/validation/flight-plan-schemas';

vi.mock('@web/features/flight-plans/components/lazy-route-map', () => ({
  LazyRouteMap: ({
    onMapClick,
    onPointDragEnd,
    onSelectPoint,
    points,
  }: Readonly<{
    onMapClick(longitude: number, latitude: number): void;
    onPointDragEnd(clientId: string, longitude: number, latitude: number): void;
    onSelectPoint(clientId: string): void;
    points: readonly FlightPlanFormValues['waypoints'][number][];
  }>) => (
    <div>
      <button onClick={() => onMapClick(108.2, 16.1)} type="button">
        Click map
      </button>
      <button onClick={() => onPointDragEnd('home', 108.3, 16.2)} type="button">
        Drag home marker
      </button>
      {points.map((point) => (
        <button key={point.clientId} onClick={() => onSelectPoint(point.clientId)} type="button">
          Select {point.clientId}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('@web/features/flight-plans/components/analysis-panel', () => ({
  AnalysisPanel: ({
    onAnalysisIdChange,
  }: Readonly<{ onAnalysisIdChange(analysisId: string): void }>) => (
    <button onClick={() => onAnalysisIdChange('analysis-1')} type="button">
      Hoàn tất phân tích kiểm thử
    </button>
  ),
}));

vi.mock('@web/features/flight-plans/components/restricted-zone-results', () => ({
  RestrictedZoneResults: () => <section>Kết quả khu vực hạn chế</section>,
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
  useAuth: () => ({ request: vi.fn(), stream: vi.fn() }),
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

function RouteEditorHarness({
  calculation,
  flightPlanId,
}: Readonly<{
  calculation?: RouteCalculation;
  flightPlanId?: string;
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
      waypoints: [point('home', 'HOME'), point('waypoint-1', 'WAYPOINT')],
    },
    mode: 'onChange',
  });
  const waypoints = useFieldArray({ control: form.control, name: 'waypoints' });
  const [activeTab, setActiveTab] = useState<'ANALYSIS' | 'MAP' | 'WAYPOINTS'>('MAP');
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [layoutVersion, setLayoutVersion] = useState(0);

  return (
    <QueryClientProvider client={queryClient}>
      <RouteEditor
        activeTab={activeTab}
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
        isSaving={false}
        layoutVersion={layoutVersion}
        maximumSpeedMps={5}
        flightPlanId={flightPlanId}
        move={waypoints.move}
        onActiveTabChange={(tab) => {
          setActiveTab(tab);
          setLayoutVersion((version) => version + 1);
        }}
        onAnalysisOpenChange={(open) => {
          setAnalysisOpen(open);
          setLayoutVersion((version) => version + 1);
        }}
        onCreatePoint={(type, longitude = 0, latitude = 0) => ({
          ...point(`new-${waypoints.fields.length}`, type),
          latitude,
          longitude,
        })}
        onRetryCalculation={() => undefined}
        onSelectedClientIdChange={setSelectedClientId}
        register={form.register}
        remove={waypoints.remove}
        routeVersion={flightPlanId === undefined ? undefined : 1}
        selectedClientId={selectedClientId}
        setValue={form.setValue}
        speedSource="Test configuration"
      />
    </QueryClientProvider>
  );
}

describe('RouteEditor', () => {
  it('adds, moves, removes, and synchronizes route points through the form state', async () => {
    render(<RouteEditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình' }));
    expect(
      screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa điểm hành trình 2' }));

    fireEvent.click(screen.getByRole('button', { name: 'Đặt điểm xuất phát' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    expect(screen.getAllByLabelText('Vĩ độ')[0]).toHaveValue(16.1);
    expect(screen.getAllByLabelText('Kinh độ')[0]).toHaveValue(108.2);

    fireEvent.click(screen.getByRole('button', { name: 'Drag home marker' }));
    expect(screen.getAllByLabelText('Vĩ độ')[0]).toHaveValue(16.2);
    expect(screen.getAllByLabelText('Kinh độ')[0]).toHaveValue(108.3);

    fireEvent.click(screen.getByRole('button', { name: 'Select new-2' }));
    await waitFor(() => expect(screen.getByText('Đã chọn')).toBeInTheDocument());
  });

  it('shows an inline speed error when the drone limit is exceeded', async () => {
    render(<RouteEditorHarness />);
    fireEvent.change(screen.getAllByLabelText('Tốc độ (m/s)')[0], { target: { value: '6' } });
    expect(await screen.findByText('Tốc độ không được vượt quá 5 m/s.')).toBeInTheDocument();
  });

  it('preserves route form data and selection while switching views and toggling analysis', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Select waypoint-1' }));
    expect(await screen.findByText('Đã chọn')).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText('Độ cao (m)')[1], { target: { value: '25' } });

    fireEvent.click(screen.getByRole('tab', { name: 'Điểm hành trình' }));
    expect(screen.getByRole('tab', { name: 'Điểm hành trình' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getAllByLabelText('Độ cao (m)')[1]).toHaveValue(25);
    expect(screen.getByText('Đã chọn')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Phân tích chuyến bay' }));
    expect(
      await screen.findByText(
        'Hãy lưu lộ trình hoàn chỉnh để tính quãng đường, thời gian di chuyển, bay treo và quay về.',
      ),
    ).toBeInTheDocument();
    const analysisHeading = screen.getByRole('heading', { name: 'Phân tích chuyến bay' });
    expect(analysisHeading).toHaveFocus();
    expect(analysisHeading.closest('aside')).toHaveClass('lg:col-span-2');
    expect(screen.getByRole('tabpanel', { name: 'Điểm hành trình' })).not.toHaveClass(
      'lg:overflow-y-auto',
    );
    expect(screen.getByRole('button', { name: 'Select waypoint-1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng phân tích' }));
    expect(screen.getByRole('button', { name: 'Phân tích chuyến bay' })).toHaveFocus();
    expect(screen.getAllByLabelText('Độ cao (m)')[1]).toHaveValue(25);
  });

  it('uses the full analysis panel for route summary without reserving an empty details column', async () => {
    render(<RouteEditorHarness calculation={routeCalculation} />);

    fireEvent.click(screen.getByRole('button', { name: 'Phân tích chuyến bay' }));

    const analysisPanel = await screen.findByRole('tabpanel', { name: 'Phân tích chuyến bay' });
    expect(
      screen.getByText(
        'Đánh giá lộ trình đã lưu dựa trên khu vực hạn chế, thời tiết, địa hình, pin và quy tắc an toàn.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tổng quan lộ trình' })).toBeInTheDocument();
    expect(screen.getByLabelText('Chỉ số lộ trình')).toHaveTextContent('2.00 km');
    expect(screen.getByRole('list', { name: 'Các mốc lộ trình' })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Kết quả phân tích chi tiết' }),
    ).not.toBeInTheDocument();
    expect(
      Array.from(analysisPanel.querySelectorAll('[class]')).some((element) =>
        element.getAttribute('class')?.includes('xl:grid-cols-2'),
      ),
    ).toBe(false);
  });

  it('renders completed analysis detail sections below the route timeline', async () => {
    render(<RouteEditorHarness calculation={routeCalculation} flightPlanId="plan-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Phân tích chuyến bay' }));
    expect(
      screen.queryByRole('heading', { name: 'Kết quả phân tích chi tiết' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tất phân tích kiểm thử' }));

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
  });

  it('announces reordering and keeps focus on an available action for the moved waypoint', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình' }));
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
