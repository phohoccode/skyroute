import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { RouteEditor } from '@web/features/flight-plans/components/route-editor';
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

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request: vi.fn() }),
}));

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

function RouteEditorHarness() {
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
        calculation={undefined}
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

    fireEvent.click(screen.getByRole('button', { name: 'Add waypoint' }));
    expect(screen.getByRole('button', { name: 'Move waypoint 2 up' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move waypoint 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove waypoint 2' }));

    fireEvent.click(screen.getByRole('button', { name: 'Set Home Point' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    expect(screen.getAllByLabelText('Latitude')[0]).toHaveValue(16.1);
    expect(screen.getAllByLabelText('Longitude')[0]).toHaveValue(108.2);

    fireEvent.click(screen.getByRole('button', { name: 'Drag home marker' }));
    expect(screen.getAllByLabelText('Latitude')[0]).toHaveValue(16.2);
    expect(screen.getAllByLabelText('Longitude')[0]).toHaveValue(108.3);

    fireEvent.click(screen.getByRole('button', { name: 'Select new-2' }));
    await waitFor(() => expect(screen.getByText('Selected')).toBeInTheDocument());
  });

  it('shows an inline speed error when the drone limit is exceeded', async () => {
    render(<RouteEditorHarness />);
    fireEvent.change(screen.getAllByLabelText('Speed (m/s)')[0], { target: { value: '6' } });
    expect(await screen.findByText('Speed cannot exceed 5 m/s.')).toBeInTheDocument();
  });

  it('preserves route form data and selection while switching views and toggling analysis', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Select waypoint-1' }));
    expect(await screen.findByText('Selected')).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText('Altitude (m)')[1], { target: { value: '25' } });

    fireEvent.click(screen.getByRole('tab', { name: 'Waypoints' }));
    expect(screen.getByRole('tab', { name: 'Waypoints' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByLabelText('Altitude (m)')[1]).toHaveValue(25);
    expect(screen.getByText('Selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Route calculation' }));
    expect(
      await screen.findByText(
        'Save a complete route to calculate distance, travel time, hover time, and return time.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Route calculation' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Close analysis drawer' }));
    expect(screen.getByRole('button', { name: 'Route calculation' })).toHaveFocus();
    expect(screen.getAllByLabelText('Altitude (m)')[1]).toHaveValue(25);
  });

  it('announces reordering and keeps focus on an available action for the moved waypoint', async () => {
    render(<RouteEditorHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Add waypoint' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move waypoint 2 up' }));

    expect(await screen.findByText('Waypoint 2 moved up.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move waypoint 1 down' })).toHaveFocus(),
    );
    expect(screen.getByText('Selected')).toBeInTheDocument();
  });
});
