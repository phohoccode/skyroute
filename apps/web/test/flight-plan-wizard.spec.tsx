import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { droneQueryKeys } from '@web/features/drones/api/drone-api';
import { FlightPlanWizard } from '@web/features/flight-plans/components/flight-plan-wizard';
import type { FlightPlan } from '@web/features/flight-plans/types';

const request = vi.fn();
const stream = vi.fn();
const push = vi.fn();
const replace = vi.fn();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request, stream }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}));

vi.mock('@web/features/flight-plans/components/route-map', () => ({
  RouteMap: ({
    onMapClick,
    toolbarActions,
  }: Readonly<{
    onMapClick(longitude: number, latitude: number): void;
    toolbarActions?: ReactNode;
  }>) => (
    <div aria-label="Bản đồ lộ trình">
      {toolbarActions}
      <button onClick={() => onMapClick(108, 16)} type="button">
        Click map
      </button>
    </div>
  ),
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
    flightPlanSpecification: {
      available: true as const,
      maximumSpeedMps: 12,
      source: 'STANDARD_MODEL' as const,
    },
    id: '10',
    updatedAt: '2026-07-19T00:00:00.000Z',
  },
  {
    archived: false,
    configuration: {
      label: 'Cấu hình do bạn cung cấp' as const,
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
    flightPlanSpecification: {
      available: true as const,
      maximumSpeedMps: 7,
      source: 'USER_PROVIDED_CONFIGURATION' as const,
    },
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
        sourceLabel: 'Mẫu tiêu chuẩn',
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
        sourceLabel: 'Cấu hình do bạn cung cấp',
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

function completePlan(routeVersion = 1, waypointCount = 2): FlightPlan {
  return {
    ...plan(routeVersion),
    routeComplete: true,
    waypoints: Array.from({ length: waypointCount }, (_, index) => ({
      altitudeMeters: '0.000',
      hoverSeconds: '0.00',
      id: String(index + 1),
      latitude: 16 + index * 0.1,
      longitude: 108 + index * 0.1,
      order: index,
      speedMps: '1.000',
      type: index === 0 ? ('HOME' as const) : ('WAYPOINT' as const),
    })),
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
  await screen.findByRole('option', { name: 'Standard drone (Mẫu tiêu chuẩn)' });
  fireEvent.change(await screen.findByLabelText('Tên kế hoạch'), {
    target: { value: 'New route' },
  });
  fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  fireEvent.change(await screen.findByLabelText('Pin cho drone đã chọn'), {
    target: { value: '11' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  await screen.findByText('Các điểm lộ trình');
  fireEvent.click(screen.getByRole('button', { name: 'Chọn điểm xuất phát trên bản đồ' }));
  fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
  fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình trên bản đồ' }));
  fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
}

function selectRoutePoint(name: RegExp): void {
  const trigger = screen.queryByRole('button', { name: /Mở bảng điểm hành trình/ });
  if (trigger !== null) fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name }));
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
    await screen.findByRole('option', { name: 'Standard drone (Mẫu tiêu chuẩn)' });

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    expect(await screen.findByText('Hãy kiểm tra các mục sau:')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên kế hoạch')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Tên kế hoạch')).toHaveFocus();
    expect(screen.getByText('1. Drone')).toBeInTheDocument();
    expect(flightPlanMutationCalls()).toHaveLength(0);
  });

  it('does not show a battery validation error when step two is first opened', async () => {
    renderWizard();
    await screen.findByRole('option', { name: 'Standard drone (Mẫu tiêu chuẩn)' });
    fireEvent.change(screen.getByLabelText('Tên kế hoạch'), { target: { value: 'QA route' } });
    fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    const battery = await screen.findByLabelText('Pin cho drone đã chọn');
    expect(battery).not.toHaveAttribute('aria-invalid');
    expect(document.querySelector('#flight-plan-battery-error')).toBeNull();
  });

  it('prefills a template route and creates exactly one plan through the template endpoint', async () => {
    const template = {
      id: '7',
      sourceFlightPlanId: '3',
      name: 'Mẫu tuyến A',
      description: null,
      reservePercent: '25.00',
      waypointCount: 2,
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
      waypoints: completePlan().waypoints,
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plan-templates/7/use' && init?.method === 'POST') {
        return Promise.resolve(completePlan(1));
      }
      if (path === '/flight-plan-templates/7') return Promise.resolve(template);
      return Promise.resolve([]);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <FlightPlanWizard mode="template" templateId="7" />
      </QueryClientProvider>,
    );

    expect(await screen.findByLabelText('Tên kế hoạch')).toHaveValue('Mẫu tuyến A');
    fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.change(await screen.findByLabelText('Pin cho drone đã chọn'), {
      target: { value: '11' },
    });
    expect(screen.getByLabelText('Tỷ lệ pin dự phòng (%)')).toHaveValue(25);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await screen.findByText('Các điểm lộ trình');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));

    await waitFor(() =>
      expect(
        request.mock.calls.filter(([path]) => path === '/flight-plan-templates/7/use'),
      ).toHaveLength(1),
    );
    expect(request.mock.calls.some(([path]) => path === '/flight-plans')).toBe(false);
    expect(request.mock.calls.some(([path]) => path === '/flight-plans/1/waypoints')).toBe(false);
    const useCall = request.mock.calls.find(([path]) => path === '/flight-plan-templates/7/use');
    const body = JSON.parse(String((useCall?.[1] as RequestInit).body)) as {
      batteryId: string;
      sourceFlightPlanId?: string;
      sourceTemplateId?: string;
      userDroneId: string;
      waypoints: readonly { order: number; type: string }[];
    };
    expect(body).toMatchObject({ batteryId: '11', userDroneId: '10' });
    expect(body.sourceFlightPlanId).toBeUndefined();
    expect(body.sourceTemplateId).toBeUndefined();
    expect(body.waypoints).toEqual([
      expect.objectContaining({ order: 0, type: 'HOME' }),
      expect.objectContaining({ order: 1, type: 'WAYPOINT' }),
    ]);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/flight-plans/1'));
  });

  it('shows standard and custom labels, resets the battery when the drone changes, and exposes the speed limit', async () => {
    renderWizard();
    const droneSelect = await screen.findByLabelText('Drone đang hoạt động');
    expect(
      await screen.findByRole('option', { name: /Standard drone \(Mẫu tiêu chuẩn\)/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: /Custom drone \(Cấu hình tùy chỉnh\)/ }),
    ).toBeInTheDocument();

    fireEvent.change(droneSelect, { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Tên kế hoạch'), { target: { value: 'Draft route' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const batterySelect = await screen.findByLabelText('Pin cho drone đã chọn');
    expect(screen.getByRole('option', { name: 'Standard battery' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Custom battery' })).not.toBeInTheDocument();
    fireEvent.change(batterySelect, { target: { value: '11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(
      (await screen.findByLabelText('Pin cho drone đã chọn')) as HTMLSelectElement,
    ).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Pin cho drone đã chọn'), {
      target: { value: '21' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(await screen.findByText('Tốc độ tối đa của drone: 7 m/s')).toBeInTheDocument();
  });

  it('disables drones without an active flight-plan specification and offers an actionable next step', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') {
        return Promise.resolve([
          {
            ...drones[0],
            displayName: 'Archived model drone',
            flightPlanSpecification: {
              available: false as const,
              reason: 'DRONE_MODEL_UNAVAILABLE' as const,
            },
            id: '30',
          },
        ]);
      }
      if (path === '/batteries') return Promise.resolve([]);
      return Promise.resolve([]);
    });

    renderWizard();

    const unavailableOption = await screen.findByRole('option', {
      name: 'Archived model drone (Chưa đủ thông số kỹ thuật)',
    });
    expect(unavailableOption).toBeDisabled();
    expect(screen.getByLabelText('Drone đang hoạt động')).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Cập nhật drone' })).toHaveAttribute('href', '/drones');
  });

  it('maps a template specification race to the drone field without losing the route', async () => {
    const template = {
      id: '7',
      name: 'Mẫu tuyến A',
      reservePercent: '25.00',
      waypoints: completePlan().waypoints,
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plan-templates/7') return Promise.resolve(template);
      if (path === '/flight-plan-templates/7/use' && init?.method === 'POST') {
        return Promise.reject(
          new ApiClientError('internal backend message', {
            code: 'DRONE_SPECIFICATION_UNAVAILABLE',
            correlationId: 'template-use-specification-race',
            status: 409,
          }),
        );
      }
      return Promise.resolve([]);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <FlightPlanWizard mode="template" templateId="7" />
      </QueryClientProvider>,
    );

    expect(await screen.findByLabelText('Tên kế hoạch')).toHaveValue('Mẫu tuyến A');
    fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.change(await screen.findByLabelText('Pin cho drone đã chọn'), {
      target: { value: '11' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await screen.findByText('Các điểm lộ trình');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));

    expect(
      await screen.findAllByText(
        'Drone đã chọn không còn thông số kỹ thuật đang hoạt động. Hãy cập nhật drone hoặc chọn drone khác.',
      ),
    ).toHaveLength(2);
    expect(screen.getByLabelText('Drone đang hoạt động')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Tên kế hoạch')).toHaveValue('Mẫu tuyến A');
    expect(
      request.mock.calls.filter(([path]) => path === '/flight-plan-templates/7/use'),
    ).toHaveLength(1);
  });

  it('keeps a new plan local until final route submission', async () => {
    renderWizard();
    await screen.findByRole('option', { name: 'Standard drone (Mẫu tiêu chuẩn)' });
    fireEvent.change(await screen.findByLabelText('Tên kế hoạch'), {
      target: { value: 'New route' },
    });
    fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const batterySelect = await screen.findByLabelText('Pin cho drone đã chọn');
    const continueButton = screen.getByRole('button', { name: 'Tiếp tục' });
    expect(continueButton).toHaveAttribute('type', 'button');
    expect(continueButton.closest('form')).toBeNull();
    expect(flightPlanMutationCalls()).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();

    fireEvent.change(batterySelect, {
      target: { value: '11' },
    });
    fireEvent.change(screen.getByLabelText('Thời gian dự kiến theo giờ địa phương'), {
      target: { value: '2030-01-01T10:00' },
    });
    fireEvent.change(screen.getByLabelText('Tỷ lệ pin dự phòng (%)'), {
      target: { value: '30' },
    });
    expect(screen.getByText(/Mức dự phòng 30% cao hơn khoảng mặc định 20–25%/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    await screen.findByText('Các điểm lộ trình');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn điểm xuất phát trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    selectRoutePoint(/^Điểm hành trình 1/);
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.4' } });
    await waitFor(() => {
      expect(flightPlanMutationCalls()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByLabelText('Pin cho drone đã chọn')).toHaveValue('11');
    expect(screen.getByLabelText('Thời gian dự kiến theo giờ địa phương')).toHaveValue(
      '2030-01-01T10:00',
    );
    expect(screen.getByLabelText('Tỷ lệ pin dự phòng (%)')).toHaveValue(30);

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(await screen.findByLabelText('Vĩ độ')).toHaveValue(16.4);
    await waitFor(() => {
      expect(flightPlanMutationCalls()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  it('keeps the Route step local when it mounts', async () => {
    renderWizard();
    await selectRouteInputs();

    expect(await screen.findByText('Các điểm lộ trình')).toBeInTheDocument();
    await waitFor(() => {
      expect(flightPlanMutationCalls()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  it('renders only the final action in the Route submit form', async () => {
    renderWizard();
    await selectRouteInputs();

    const finalForm = screen.getByTestId('flight-plan-final-form');
    const createButton = screen.getByRole('button', { name: 'Tạo kế hoạch bay' });
    expect(finalForm).toHaveClass('motion-step-enter');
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
    expect(screen.getByText('3. Lộ trình')).toBeInTheDocument();
  });

  it('keeps a hydrated battery selection when moving between the route and battery steps', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans/1') return Promise.resolve(plan());
      return Promise.resolve([]);
    });
    renderWizard('1');

    await screen.findByRole('heading', { name: 'Chỉnh sửa New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const batterySelect = await screen.findByLabelText('Pin cho drone đã chọn');
    expect(batterySelect).toHaveValue('11');

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await screen.findByText('Các điểm lộ trình');
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(await screen.findByLabelText('Pin cho drone đã chọn')).toHaveValue('11');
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

    await screen.findByRole('heading', { name: 'Chỉnh sửa New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const batterySelect = await screen.findByLabelText('Pin cho drone đã chọn');
    expect(batterySelect).toHaveValue('11');

    await client.invalidateQueries({ queryKey: droneQueryKeys.batteries });
    await waitFor(() => expect(batteryRequestCount).toBe(2));
    expect(screen.getByLabelText('Pin cho drone đã chọn')).toHaveValue('11');
  });

  it('keeps an unavailable hydrated battery selected and explains why it cannot be used', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve([]);
      if (path === '/flight-plans/1') return Promise.resolve(plan());
      return Promise.resolve([]);
    });
    renderWizard('1');

    await screen.findByRole('heading', { name: 'Chỉnh sửa New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(await screen.findByLabelText('Pin cho drone đã chọn')).toHaveValue('11');
    expect(
      screen.getByText(
        'Pin đã chọn không còn hoạt động hoặc không khả dụng. Hãy chọn pin đang hoạt động khác.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.queryByText('Các điểm lộ trình')).not.toBeInTheDocument();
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

    await screen.findByRole('heading', { name: 'Chỉnh sửa New route' });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(await screen.findByLabelText('Pin cho drone đã chọn')).toHaveValue('11');
    expect(
      screen.getByText('Pin đã chọn không thuộc drone này. Hãy chọn pin của drone đã chọn.'),
    ).toBeInTheDocument();
  });

  it('keeps contiguous route ordering and submits metadata then route exactly once', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans' && init?.method === 'POST') return Promise.resolve(plan());
      if (path === '/flight-plans/1' && init?.method === 'PATCH') return Promise.resolve(plan());
      if (path === '/flight-plans/1/waypoints' && init?.method === 'PUT') {
        return Promise.resolve(completePlan(1, 3));
      }
      return Promise.resolve([]);
    });
    renderWizard();
    await selectRouteInputs();
    expect(flightPlanMutationCalls()).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' }));
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.2' } });
    fireEvent.change(screen.getByLabelText('Kinh độ'), { target: { value: '108.2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm' }));
    expect(
      screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Di chuyển điểm hành trình 2 lên' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));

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
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Bắt đầu phân tích' })).toHaveAttribute(
        'data-analysis-eligibility',
        'ELIGIBLE',
      ),
    );
  });

  it('persists a non-default reserve without replacing it with 20', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve(batteries);
      if (path === '/flight-plans' && init?.method === 'POST') {
        return Promise.resolve({ ...plan(), reservePercent: '30.00' });
      }
      if (path === '/flight-plans/1/waypoints' && init?.method === 'PUT') {
        return Promise.resolve({ ...completePlan(), reservePercent: '30.00' });
      }
      return Promise.resolve([]);
    });
    renderWizard();
    await screen.findByRole('option', { name: 'Standard drone (Mẫu tiêu chuẩn)' });
    fireEvent.change(screen.getByLabelText('Tên kế hoạch'), { target: { value: 'Reserve route' } });
    fireEvent.change(screen.getByLabelText('Drone đang hoạt động'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.change(await screen.findByLabelText('Pin cho drone đã chọn'), {
      target: { value: '11' },
    });
    fireEvent.change(screen.getByLabelText('Tỷ lệ pin dự phòng (%)'), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await screen.findByText('Các điểm lộ trình');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn điểm xuất phát trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm điểm hành trình trên bản đồ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Click map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/flight-plans/1'));
    const createCall = request.mock.calls.find(
      ([path, init]) =>
        path === '/flight-plans' && (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(JSON.parse((createCall?.[1] as RequestInit).body as string)).toMatchObject({
      reservePercent: 30,
    });
  });

  it('blocks a route speed above the selected drone limit before saving', async () => {
    renderWizard();
    await selectRouteInputs();
    selectRoutePoint(/^Điểm xuất phát/);
    fireEvent.change(screen.getByLabelText('Tốc độ (m/s)'), { target: { value: '13' } });
    expect(await screen.findByText('Tốc độ không được vượt quá 12 m/s.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));
    expect(await screen.findByText('Đã có phiên bản lộ trình mới hơn.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Chỉnh sửa New route' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải phiên bản mới nhất' })).toBeInTheDocument();
    expect(request.mock.calls.filter(([path]) => path === '/flight-plans')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Tải phiên bản mới nhất' }));
    expect(
      screen.getByRole('alertdialog', { name: 'Bỏ thay đổi và tải phiên bản mới nhất?' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(request).not.toHaveBeenCalledWith('/flight-plans/1');

    fireEvent.click(screen.getByRole('button', { name: 'Tải phiên bản mới nhất' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ thay đổi và tải lại' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/flight-plans/1'));
    expect(request.mock.calls.filter(([path]) => path === '/flight-plans')).toHaveLength(1);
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
        return Promise.resolve(completePlan());
      }
      return Promise.resolve([]);
    });
    renderWizard();
    await selectRouteInputs();
    selectRoutePoint(/^Điểm hành trình 1/);
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));

    expect(
      await screen.findByText('Dịch vụ tạm thời không khả dụng. Hãy thử lại sau ít phút.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ')).toHaveValue(16.4);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lưu lại' }));

    await waitFor(() => expect(routeAttempts).toBe(2));
    expect(request.mock.calls.filter(([path]) => path === '/flight-plans')).toHaveLength(1);
    expect(await screen.findByText('Đã lưu thay đổi')).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch bay' }));

    expect(await screen.findByText('Đang lưu thay đổi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đang lưu lộ trình...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Nhập tọa độ thủ công' })).toBeDisabled();
    expect(completeRoute).toBeDefined();
    completeRoute?.(completePlan());
    expect(await screen.findByText('Đã lưu thay đổi')).toBeInTheDocument();
  });

  it('warns before leaving unsaved work and only navigates after confirmation', async () => {
    renderWizard();
    await selectRouteInputs();
    selectRoutePoint(/^Điểm hành trình 1/);
    fireEvent.change(screen.getByLabelText('Vĩ độ'), { target: { value: '16.4' } });
    expect(await screen.findByText('Có thay đổi chưa lưu')).toBeInTheDocument();

    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Kế hoạch' }));
    expect(screen.getByRole('alertdialog', { name: 'Bỏ thay đổi chưa lưu?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Kế hoạch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ thay đổi và rời đi' }));
    expect(push).toHaveBeenCalledWith('/flight-plans');
  });
});
