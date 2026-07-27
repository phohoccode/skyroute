import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { droneQueryKeys } from '@web/features/drones/api/drone-api';
import { FlightPlanWizard } from '@web/features/flight-plans/components/flight-plan-wizard';
import type { FlightPlan } from '@web/features/flight-plans/types';

const request = vi.fn();
const push = vi.fn();
const replace = vi.fn();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}));

vi.mock('@web/features/flight-plans/components/route-map', () => ({
  RouteMap: () => <div aria-label="Route map" />,
}));

const drones = [
  {
    archived: false,
    configuration: {
      droneModel: {
        cruiseSpeedMps: '8.000',
        id: 'model-1',
        manufacturer: 'SkyRoute',
        maxSpeedMps: '12.000',
        maxWindSpeedMps: '8.000',
        modelName: 'Standard',
        nominalFlightMinutes: '20.00',
        version: 1,
        weightKg: '1.000',
      },
      type: 'STANDARD' as const,
    },
    createdAt: '2026-07-19T00:00:00.000Z',
    displayName: 'Standard drone',
    id: '10',
    updatedAt: '2026-07-19T00:00:00.000Z',
  },
  {
    archived: false,
    configuration: {
      label: 'User-provided configuration' as const,
      specs: {
        cruiseSpeedMps: 5,
        maxSpeedMps: 7,
        maxWindSpeedMps: 5,
        nominalFlightMinutes: 15,
        weightKg: 1,
      },
      type: 'CUSTOM' as const,
    },
    createdAt: '2026-07-19T00:00:00.000Z',
    displayName: 'Custom drone',
    id: '20',
    updatedAt: '2026-07-19T00:00:00.000Z',
  },
];

const batteries = [
  {
    archived: false,
    createdAt: '2026-07-19T00:00:00.000Z',
    cycleCount: null,
    effectiveSpecifications: {
      capacity: {
        effectiveMilliampHours: '5000',
        nominalMilliampHours: '5000',
        unit: 'mAh' as const,
      },
      flightTimeBasis: {
        effectiveMinutes: '20',
        nominalMinutes: '20',
        source: 'STANDARD_MODEL' as const,
        sourceLabel: 'Standard model',
        unit: 'minutes' as const,
      },
      formula: 'test',
      healthPercent: '100',
    },
    id: '11',
    name: 'Standard battery',
    updatedAt: '2026-07-19T00:00:00.000Z',
    userDroneId: '10',
  },
  {
    archived: false,
    createdAt: '2026-07-19T00:00:00.000Z',
    cycleCount: null,
    effectiveSpecifications: {
      capacity: {
        effectiveMilliampHours: '4000',
        nominalMilliampHours: '4000',
        unit: 'mAh' as const,
      },
      flightTimeBasis: {
        effectiveMinutes: '15',
        nominalMinutes: '15',
        source: 'USER_PROVIDED_CONFIGURATION' as const,
        sourceLabel: 'User-provided configuration',
        unit: 'minutes' as const,
      },
      formula: 'test',
      healthPercent: '100',
    },
    id: '21',
    name: 'Custom battery',
    updatedAt: '2026-07-19T00:00:00.000Z',
    userDroneId: '20',
  },
];

function plan(routeVersion = 0): FlightPlan {
  return {
    archived: false,
    batteryId: '11',
    batteryName: 'Standard battery',
    createdAt: '2026-07-19T00:00:00.000Z',
    id: '1',
    name: 'New route',
    reservePercent: '20.00',
    routeComplete: false,
    routeVersion,
    scheduledAt: '2030-01-01T10:00:00.000Z',
    status: 'DRAFT',
    updatedAt: '2026-07-19T00:00:00.000Z',
    userDroneId: '10',
    userDroneName: 'Standard drone',
    waypoints: [],
  };
}

function renderWizard(planId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        {planId === undefined ? (
          <FlightPlanWizard mode="create" />
        ) : (
          <FlightPlanWizard mode="edit" planId={planId} />
        )}
      </QueryClientProvider>,
    ),
  };
}

function flightPlanMutationCalls(): readonly unknown[][] {
  return request.mock.calls.filter(([path, init]) => {
    if (typeof path !== 'string' || init === undefined || typeof init !== 'object') return false;
    const method = (init as RequestInit).method;
    return (
      (path === '/flight-plans' && method === 'POST') ||
      (/^\/flight-plans\/\d+$/.test(path) && method === 'PATCH') ||
      (/^\/flight-plans\/\d+\/waypoints$/.test(path) && method === 'PUT')
    );
  });
}

async function selectRouteInputs(): Promise<void> {
  await screen.findByRole('option', { name: 'Standard drone (Standard model)' });
  fireEvent.change(await screen.findByLabelText('Plan name'), { target: { value: 'New route' } });
  fireEvent.change(screen.getByLabelText('Active drone'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  fireEvent.change(await screen.findByLabelText('Battery for selected drone'), {
    target: { value: '11' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByText('Route points');
}

describe('FlightPlanWizard', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      return Promise.resolve([]);
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('summarizes validation errors and focuses the first invalid field without changing steps', async () => {
    renderWizard();
    await screen.findByRole('option', { name: 'Standard drone (Standard model)' });

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Check the following before continuing:')).toBeInTheDocument();
    expect(screen.getByLabelText('Plan name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Plan name')).toHaveFocus();
    expect(screen.getByText('1. Drone')).toBeInTheDocument();
    expect(flightPlanMutationCalls()).toHaveLength(0);
  });

  it('shows standard and custom labels, resets the battery when the drone changes, and exposes speed source', async () => {
    renderWizard();
    const droneSelect = await screen.findByLabelText('Active drone');
    expect(
      await screen.findByRole('option', { name: /Standard drone \(Standard model\)/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: /Custom drone \(Custom configuration\)/ }),
    ).toBeInTheDocument();

    fireEvent.change(droneSelect, { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Plan name'), { target: { value: 'Draft route' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const batterySelect = await screen.findByLabelText('Battery for selected drone');
    expect(screen.getByRole('option', { name: 'Standard battery' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Custom battery' })).not.toBeInTheDocument();
    fireEvent.change(batterySelect, { target: { value: '11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.change(screen.getByLabelText('Active drone'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      (await screen.findByLabelText('Battery for selected drone')) as HTMLSelectElement,
    ).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Battery for selected drone'), {
      target: { value: '21' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/Maximum speed: 7 m\/s/)).toHaveTextContent(
      'User-provided configuration',
    );
  });

  it('keeps a new plan local until final route submission', async () => {
    renderWizard();
    await screen.findByRole('option', { name: 'Standard drone (Standard model)' });
    fireEvent.change(await screen.findByLabelText('Plan name'), { target: { value: 'New route' } });
    fireEvent.change(screen.getByLabelText('Active drone'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const batterySelect = await screen.findByLabelText('Battery for selected drone');
    const continueButton = screen.getByRole('button', { name: 'Continue' });
    expect(continueButton).toHaveAttribute('type', 'button');
    expect(continueButton.closest('form')).toBeNull();
    expect(flightPlanMutationCalls()).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();

    fireEvent.change(batterySelect, {
      target: { value: '11' },
    });
    fireEvent.change(screen.getByLabelText('Scheduled local time'), {
      target: { value: '2030-01-01T10:00' },
    });
    fireEvent.change(screen.getByLabelText('Reserve percentage'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await screen.findByText('Route points');
    fireEvent.change(screen.getAllByLabelText('Latitude')[1], { target: { value: '16.4' } });
    await waitFor(() => {
      expect(flightPlanMutationCalls()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Battery for selected drone')).toHaveValue('11');
    expect(screen.getByLabelText('Scheduled local time')).toHaveValue('2030-01-01T10:00');
    expect(screen.getByLabelText('Reserve percentage')).toHaveValue(25);

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findAllByLabelText('Latitude'))[1]).toHaveValue(16.4);
    await waitFor(() => {
      expect(flightPlanMutationCalls()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  it('keeps the Route step local when it mounts', async () => {
    renderWizard();
    await selectRouteInputs();

    expect(await screen.findByText('Route points')).toBeInTheDocument();
    await waitFor(() => {
      expect(flightPlanMutationCalls()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  it('renders only the final action in the Route submit form', async () => {
    renderWizard();
    await selectRouteInputs();

    const finalForm = screen.getByTestId('flight-plan-final-form');
    const createButton = screen.getByRole('button', { name: 'Create flight plan' });
    expect(createButton.closest('form')).toBe(finalForm);
    expect(createButton).toHaveAttribute('type', 'submit');
    expect(createButton).toHaveAttribute('name', 'intent');
    expect(createButton).toHaveAttribute('value', 'create-flight-plan');
  });

  it('ignores submit events not initiated by the final create button', async () => {
    renderWizard();
    await selectRouteInputs();

    await act(async () => {
      fireEvent.submit(screen.getByTestId('flight-plan-final-form'));
    });

    expect(flightPlanMutationCalls()).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText('3. Route')).toBeInTheDocument();
  });

  it('keeps a hydrated battery selection when moving between the route and battery steps', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans/1') return Promise.resolve(plan());
      return Promise.resolve([]);
    });
    renderWizard('1');

    await screen.findByRole('heading', { name: 'Edit New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const batterySelect = await screen.findByLabelText('Battery for selected drone');
    expect(batterySelect).toHaveValue('11');

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('Route points');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByLabelText('Battery for selected drone')).toHaveValue('11');
  });

  it('keeps a valid battery selection when the battery query refetches', async () => {
    let batteryRequestCount = 0;
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') {
        batteryRequestCount += 1;
        return Promise.resolve([...batteries]);
      }
      if (path === '/flight-plans/1') return Promise.resolve(plan());
      return Promise.resolve([]);
    });
    const { client } = renderWizard('1');

    await screen.findByRole('heading', { name: 'Edit New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const batterySelect = await screen.findByLabelText('Battery for selected drone');
    expect(batterySelect).toHaveValue('11');

    await client.invalidateQueries({ queryKey: droneQueryKeys.batteries });
    await waitFor(() => expect(batteryRequestCount).toBe(2));
    expect(screen.getByLabelText('Battery for selected drone')).toHaveValue('11');
  });

  it('keeps an unavailable hydrated battery selected and explains why it cannot be used', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve([]);
      if (path === '/flight-plans/1') return Promise.resolve(plan());
      return Promise.resolve([]);
    });
    renderWizard('1');

    await screen.findByRole('heading', { name: 'Edit New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('Battery for selected drone')).toHaveValue('11');
    expect(
      screen.getByText(
        'The selected battery is no longer active or is unavailable. Choose another active battery.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.queryByText('Route points')).not.toBeInTheDocument();
  });

  it('keeps a battery that belongs to another drone selected and explains the mismatch', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') {
        return Promise.resolve([{ ...batteries[0], userDroneId: '20' }]);
      }
      if (path === '/flight-plans/1') return Promise.resolve(plan());
      return Promise.resolve([]);
    });
    renderWizard('1');

    await screen.findByRole('heading', { name: 'Edit New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('Battery for selected drone')).toHaveValue('11');
    expect(
      screen.getByText(
        'The selected battery does not belong to the selected drone. Choose a battery for this drone.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps contiguous route ordering and submits metadata then route exactly once', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans' && init?.method === 'POST') return Promise.resolve(plan());
      if (path === '/flight-plans/1' && init?.method === 'PATCH') return Promise.resolve(plan());
      if (path === '/flight-plans/1/waypoints' && init?.method === 'PUT') {
        return Promise.resolve({ ...plan(1), routeComplete: true });
      }
      return Promise.resolve([]);
    });
    renderWizard();
    await selectRouteInputs();
    expect(flightPlanMutationCalls()).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add waypoint' }));
    expect(screen.getByRole('button', { name: 'Move waypoint 2 up' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move waypoint 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create flight plan' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plans/1/waypoints',
        expect.objectContaining({ method: 'PUT' }),
      ),
    );
    expect(
      request.mock.calls.filter(
        ([path, init]) =>
          path === '/flight-plans' && (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toHaveLength(1);
    const routeCall = request.mock.calls.find(([path]) => path === '/flight-plans/1/waypoints');
    const routePayload = JSON.parse((routeCall?.[1] as RequestInit).body as string) as {
      expectedRouteVersion: number;
      waypoints: readonly { clientId?: string; order: number }[];
    };
    expect(routePayload.expectedRouteVersion).toBe(0);
    expect(routePayload.waypoints.map((item) => item.order)).toEqual([0, 1, 2]);
    expect(routePayload.waypoints.every((item) => item.clientId === undefined)).toBe(true);
    expect(replace).toHaveBeenCalledWith('/flight-plans/1');
  });

  it('blocks a route speed above the selected drone limit before saving', async () => {
    renderWizard();
    await selectRouteInputs();
    fireEvent.change(screen.getAllByLabelText('Speed (m/s)')[0], { target: { value: '13' } });
    expect(await screen.findByText('Speed cannot exceed 12 m/s.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create flight plan' }));
    await waitFor(() =>
      expect(request).not.toHaveBeenCalledWith('/flight-plans', expect.anything()),
    );
  });

  it('retains a created draft after route failure and exposes conflict reload without duplicate create', async () => {
    const conflict = new ApiClientError('backend detail', {
      code: 'ROUTE_VERSION_CONFLICT',
      correlationId: 'test-correlation-id',
      status: 409,
    });
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans' && init?.method === 'POST') return Promise.resolve(plan());
      if (path === '/flight-plans/1') return Promise.resolve(plan(2));
      if (path === '/flight-plans/1/waypoints') return Promise.reject(conflict);
      return Promise.resolve([]);
    });
    renderWizard();
    await selectRouteInputs();
    fireEvent.click(screen.getByRole('button', { name: 'Create flight plan' }));
    expect(await screen.findByText('A newer route version exists.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Edit New route' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload latest version' })).toBeInTheDocument();
    expect(request.mock.calls.filter(([path]) => path === '/flight-plans')).toHaveLength(1);

    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    fireEvent.click(screen.getByRole('button', { name: 'Reload latest version' }));
    expect(request).not.toHaveBeenCalledWith('/flight-plans/1');

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload latest version' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/flight-plans/1'));
    expect(await screen.findByText('Route version 2')).toBeInTheDocument();
  });

  it('preserves local values after a route failure and retries the existing draft without a duplicate create', async () => {
    let routeAttempts = 0;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans' && init?.method === 'POST') return Promise.resolve(plan());
      if (path === '/flight-plans/1' && init?.method === 'PATCH') return Promise.resolve(plan());
      if (path === '/flight-plans/1/waypoints' && init?.method === 'PUT') {
        routeAttempts += 1;
        if (routeAttempts === 1) {
          return Promise.reject(
            new ApiClientError('backend detail', {
              code: 'SERVICE_UNAVAILABLE',
              correlationId: 'test-correlation-id',
              status: 503,
            }),
          );
        }
        return Promise.resolve({ ...plan(1), routeComplete: true });
      }
      return Promise.resolve([]);
    });
    renderWizard();
    await selectRouteInputs();
    fireEvent.change(screen.getAllByLabelText('Latitude')[1], { target: { value: '16.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create flight plan' }));

    expect(
      await screen.findByText('The service is temporarily unavailable. Try again shortly.'),
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText('Latitude')[1]).toHaveValue(16.4);
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));

    await waitFor(() => expect(routeAttempts).toBe(2));
    expect(request.mock.calls.filter(([path]) => path === '/flight-plans')).toHaveLength(1);
    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
  });

  it('shows a saving state and disables route mutations until the save completes', async () => {
    let completeRoute: ((value: FlightPlan) => void) | undefined;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans' && init?.method === 'POST') return Promise.resolve(plan());
      if (path === '/flight-plans/1/waypoints' && init?.method === 'PUT') {
        return new Promise<FlightPlan>((resolve) => {
          completeRoute = resolve;
        });
      }
      return Promise.resolve([]);
    });
    renderWizard();
    await selectRouteInputs();
    fireEvent.click(screen.getByRole('button', { name: 'Create flight plan' }));

    expect(await screen.findByText('Saving changes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saving route...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add waypoint' })).toBeDisabled();
    expect(completeRoute).toBeDefined();
    completeRoute?.({ ...plan(1), routeComplete: true });
    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
  });

  it('warns before leaving unsaved work and only navigates after confirmation', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    renderWizard();
    await selectRouteInputs();
    fireEvent.change(screen.getAllByLabelText('Latitude')[1], { target: { value: '16.4' } });
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();

    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Plans' }));
    expect(push).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Plans' }));
    expect(push).toHaveBeenCalledWith('/flight-plans');
  });
});
