import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { DroneManagementPage } from '@web/features/drones/components/drone-management-page';
import type { Battery, DroneModel, UserDrone } from '@web/features/drones/types';

const request = vi.fn();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request,
    state: {
      status: 'authenticated',
      user: {
        id: '1',
        displayName: 'Pilot',
        email: 'pilot@example.com',
        role: 'USER',
        status: 'ACTIVE',
        createdAt: '2026-07-19T00:00:00.000Z',
        updatedAt: '2026-07-19T00:00:00.000Z',
        lastLoginAt: null,
      },
    },
  }),
}));

const model: DroneModel = {
  id: '10',
  manufacturer: 'DJI',
  modelName: 'Mavic 3',
  version: 2,
  weightKg: '0.895',
  cruiseSpeedMps: '10.000',
  maxSpeedMps: '21.000',
  maxWindSpeedMps: '12.000',
  nominalFlightMinutes: '46.000',
};

const drone: UserDrone = {
  id: '1',
  displayName: 'Survey drone',
  archived: false,
  createdAt: '2026-07-19T00:00:00.000Z',
  updatedAt: '2026-07-19T00:00:00.000Z',
  flightPlanSpecification: {
    available: true,
    maximumSpeedMps: 21,
    source: 'STANDARD_MODEL',
  },
  configuration: { type: 'STANDARD', droneModel: model },
};

const customDrone: UserDrone = {
  id: '2',
  displayName: 'Custom unit',
  archived: false,
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T00:00:00.000Z',
  flightPlanSpecification: {
    available: true,
    maximumSpeedMps: 20,
    source: 'USER_PROVIDED_CONFIGURATION',
  },
  configuration: {
    type: 'CUSTOM',
    label: 'User-provided configuration',
    specs: {
      weightKg: 1.25,
      cruiseSpeedMps: 12,
      maxSpeedMps: 20,
      maxWindSpeedMps: 10,
      nominalFlightMinutes: 35,
    },
  },
};

const battery: Battery = {
  id: '20',
  userDroneId: '1',
  name: 'Main battery',
  archived: false,
  cycleCount: null,
  createdAt: '2026-07-19T00:00:00.000Z',
  updatedAt: '2026-07-19T00:00:00.000Z',
  effectiveSpecifications: {
    healthPercent: '80.00',
    formula: 'nominalValue × healthPercent ÷ 100',
    capacity: { nominalMilliampHours: '5000.000', effectiveMilliampHours: '4000.000', unit: 'mAh' },
    flightTimeBasis: {
      nominalMinutes: '46.000',
      effectiveMinutes: '36.800',
      source: 'STANDARD_MODEL',
      sourceLabel: 'DJI Mavic 3 v2',
      unit: 'minutes',
    },
  },
};

const customBattery: Battery = {
  ...battery,
  id: '21',
  userDroneId: '2',
  name: 'Custom battery',
  effectiveSpecifications: {
    ...battery.effectiveSpecifications,
    flightTimeBasis: {
      ...battery.effectiveSpecifications.flightTimeBasis,
      nominalMinutes: '35.000',
      effectiveMinutes: '28.000',
      source: 'USER_PROVIDED_CONFIGURATION',
      sourceLabel: 'User-provided configuration',
    },
  },
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const result = render(
    <QueryClientProvider client={queryClient}>
      <DroneManagementPage />
    </QueryClientProvider>,
  );

  return { ...result, queryClient };
}

function submitButton(name: string): HTMLButtonElement {
  const button = screen
    .getAllByRole('button', { name })
    .find((candidate) => candidate.getAttribute('type') === 'submit');

  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`Expected submit button named ${name}`);
  }

  return button;
}

function actionButton(name: string): HTMLButtonElement {
  const button = screen
    .getAllByRole('button', { name })
    .find((candidate) => candidate.getAttribute('type') === 'button');

  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`Expected action button named ${name}`);
  }

  return button;
}

function respondWith(drones: readonly UserDrone[], batteries: readonly Battery[]) {
  request.mockImplementation((path: string, init?: RequestInit) => {
    if (path === '/drone-models') return Promise.resolve([model]);
    if (path === '/drones' && init?.method === undefined) return Promise.resolve(drones);
    if (path === '/batteries') return Promise.resolve(batteries);
    if (path === '/drones' && init?.method === 'POST') return Promise.resolve(drone);
    if (path === '/drones/1' && init?.method === 'PATCH') return Promise.resolve(drone);
    if (path === '/drones/1' && init?.method === 'DELETE')
      return Promise.resolve({ ...drone, archived: true });
    if (path === '/drones/1/batteries' && init?.method === 'POST') return Promise.resolve(battery);
    if (path === '/batteries/20' && init?.method === 'PATCH') return Promise.resolve(battery);
    if (path === '/batteries/20' && init?.method === 'DELETE')
      return Promise.resolve({ ...battery, archived: true });
    return Promise.resolve(undefined);
  });
}

describe('DroneManagementPage', () => {
  beforeEach(() => {
    request.mockReset();
  });

  it('shows loading then an empty active-drone state with an explicit action', async () => {
    let resolveDrones: ((value: readonly UserDrone[]) => void) | undefined;
    request.mockImplementation((path: string) => {
      if (path === '/drones')
        return new Promise((resolve) => {
          resolveDrones = resolve;
        });
      return Promise.resolve(path === '/drone-models' ? [model] : []);
    });
    renderPage();

    expect(screen.getByRole('status', { name: 'Đang tải drone' })).toBeInTheDocument();
    resolveDrones?.([]);

    expect(await screen.findByText('Chưa có drone')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Thêm drone' })).not.toHaveLength(0);
    expect(request).not.toHaveBeenCalledWith('/batteries');
  });

  it('returns focus to the action that opened a form dialog', async () => {
    respondWith([drone], [battery]);
    renderPage();

    const addButton = await screen.findByRole('button', { name: 'Thêm drone' });
    addButton.focus();
    fireEvent.click(addButton);
    expect(screen.getByRole('dialog', { name: 'Thêm drone' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(addButton).toHaveFocus());
  });

  it('renders an actionable retry after a safe list error', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/drones') {
        return Promise.reject(
          new ApiClientError('raw server message', {
            code: 'SERVER_ERROR',
            correlationId: null,
            status: 500,
          }),
        );
      }
      return Promise.resolve(path === '/drone-models' ? [model] : []);
    });
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Dịch vụ tạm thời không khả dụng.');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/drones'));
    expect(screen.queryByText('raw server message')).not.toBeInTheDocument();
  });

  it('submits a standard drone payload without owner data and prevents a duplicate save', async () => {
    respondWith([], []);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Thêm drone' }));
    expect(screen.getByRole('dialog', { name: 'Thêm drone' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tên drone'), { target: { value: '  Field unit  ' } });
    fireEvent.change(screen.getByLabelText('Mẫu đang hoạt động trong danh mục'), {
      target: { value: '10' },
    });
    fireEvent.click(submitButton('Thêm drone'));
    fireEvent.click(submitButton('Thêm drone'));

    await waitFor(() => {
      const calls = request.mock.calls.filter(
        ([path, init]) =>
          path === '/drones' && (init as RequestInit | undefined)?.method === 'POST',
      );
      expect(calls).toHaveLength(1);
      expect(JSON.parse(String((calls[0]?.[1] as RequestInit).body))).toEqual({
        displayName: 'Field unit',
        droneModelId: '10',
      });
    });
  });

  it('submits custom specifications without a catalog model and validates speed relationship', async () => {
    respondWith([], []);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Thêm drone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cấu hình tùy chỉnh' }));
    fireEvent.change(screen.getByLabelText('Tên drone'), { target: { value: 'Custom unit' } });
    fireEvent.change(screen.getByLabelText('Tốc độ hành trình (m/s)'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Tốc độ tối đa (m/s)'), { target: { value: '10' } });
    fireEvent.click(submitButton('Thêm drone'));
    expect(
      await screen.findByText('Tốc độ tối đa phải lớn hơn hoặc bằng tốc độ hành trình.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Tốc độ tối đa - Tốc độ tối đa phải lớn hơn hoặc bằng tốc độ hành trình.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Tốc độ tối đa (m/s)')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(screen.getByLabelText('Tốc độ tối đa (m/s)'), { target: { value: '20' } });
    fireEvent.click(submitButton('Thêm drone'));
    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, init]) =>
          path === '/drones' && (init as RequestInit | undefined)?.method === 'POST',
      );
      const payload = JSON.parse(String((call?.[1] as RequestInit).body));
      expect(payload).toMatchObject({
        displayName: 'Custom unit',
        customSpecs: { cruiseSpeedMps: 15, maxSpeedMps: 20 },
      });
      expect(payload).not.toHaveProperty('droneModelId');
      expect(payload).not.toHaveProperty('ownerId');
    });
  });

  it('edits the selected drone through the detail action without changing its ownership', async () => {
    respondWith([drone], [battery]);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa Survey drone' }));
    expect(screen.getByRole('dialog', { name: 'Chỉnh sửa Survey drone' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tên drone'), {
      target: { value: '  Survey drone updated  ' },
    });
    fireEvent.click(submitButton('Lưu drone'));

    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, init]) =>
          path === '/drones/1' && (init as RequestInit | undefined)?.method === 'PATCH',
      );
      const payload = JSON.parse(String((call?.[1] as RequestInit).body));
      expect(payload).toEqual({ displayName: 'Survey drone updated', droneModelId: '10' });
      expect(payload).not.toHaveProperty('ownerId');
    });
  });

  it('keeps a clear selected drone and translates configuration sources in master-detail', async () => {
    respondWith([drone, customDrone], [battery, customBattery]);
    renderPage();

    const selectedButton = await screen.findByRole('button', { name: 'Đang xem Survey drone' });
    expect(selectedButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Survey drone' })).toBeInTheDocument();
    expect(screen.getAllByText('Từ danh mục SkyRoute').length).toBeGreaterThan(0);
    const detail = screen.getByRole('region', { name: 'Survey drone' });
    expect(detail).toHaveClass('min-w-0', 'lg:border-l');
    expect(detail.parentElement).toHaveClass(
      'grid',
      'lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)]',
    );

    const customButton = screen.getByRole('button', { name: 'Xem chi tiết Custom unit' });
    expect(customButton.tagName).toBe('BUTTON');
    customButton.focus();
    expect(customButton).toHaveFocus();
    fireEvent.click(customButton);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Custom unit' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Thông số do bạn nhập').length).toBeGreaterThan(0);
    expect(screen.queryByText('User-provided configuration')).not.toBeInTheDocument();
    const customDetail = screen.getByRole('region', { name: 'Custom unit' });
    expect(within(customDetail).getByText('Custom battery')).toBeInTheDocument();
    expect(within(customDetail).queryByText('Main battery')).not.toBeInTheDocument();
  });

  it('keeps selection by ID across refetch and derives the selected record from fresh query data', async () => {
    let drones = [drone, customDrone];
    request.mockImplementation((path: string) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve([battery]);
      return Promise.resolve(undefined);
    });
    const { queryClient } = renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết Custom unit' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Custom unit' }),
    ).toBeInTheDocument();

    drones = [
      { ...drone, displayName: 'Survey drone refreshed' },
      { ...customDrone, displayName: 'Custom unit refreshed' },
    ];
    await queryClient.invalidateQueries({ queryKey: ['drones'] });

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Custom unit refreshed' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đang xem Custom unit refreshed' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('falls back safely when the selected drone disappears after refetch', async () => {
    let drones = [drone, customDrone];
    request.mockImplementation((path: string) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve([battery]);
      return Promise.resolve(undefined);
    });
    const { queryClient } = renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết Custom unit' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Custom unit' }),
    ).toBeInTheDocument();

    drones = [drone];
    await queryClient.invalidateQueries({ queryKey: ['drones'] });

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Survey drone' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đang xem Survey drone' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('does not reset an edited drone draft during a background refetch', async () => {
    let drones = [drone];
    request.mockImplementation((path: string) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones') return Promise.resolve(drones);
      if (path === '/batteries') return Promise.resolve([battery]);
      return Promise.resolve(undefined);
    });
    const { queryClient } = renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa Survey drone' }));
    fireEvent.change(screen.getByLabelText('Tên drone'), { target: { value: 'Unsaved draft' } });

    drones = [{ ...drone, displayName: 'Server refresh' }];
    await queryClient.invalidateQueries({ queryKey: ['drones'] });

    expect(
      await screen.findByRole('dialog', { name: 'Chỉnh sửa Server refresh' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Tên drone')).toHaveValue('Unsaved draft');
  });

  it('shows localized effective values and supports default and explicit zero battery health', async () => {
    respondWith([drone], [battery]);
    renderPage();

    expect(await screen.findByText('4.000 mAh')).toBeInTheDocument();
    expect(screen.getByText('36,8 phút')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getAllByText('Từ danh mục SkyRoute').length).toBeGreaterThan(0);
    expect(
      screen.queryByText(/STANDARD_MODEL|USER_PROVIDED_CONFIGURATION|minutes/),
    ).not.toBeInTheDocument();
    fireEvent.click(actionButton('Thêm pin'));
    expect(screen.getByRole('dialog', { name: 'Thêm pin' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tên/Nhãn pin'), { target: { value: 'New battery' } });
    fireEvent.change(screen.getByLabelText('Dung lượng pin (mAh)'), {
      target: { value: '5000' },
    });
    fireEvent.click(submitButton('Thêm pin'));
    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, init]) =>
          path === '/drones/1/batteries' && (init as RequestInit | undefined)?.method === 'POST',
      );
      expect(JSON.parse(String((call?.[1] as RequestInit).body))).toMatchObject({
        healthPercent: 100,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa Main battery' }));
    fireEvent.change(screen.getByLabelText('Tình trạng pin (%)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu pin' }));
    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, init]) =>
          path === '/batteries/20' && (init as RequestInit | undefined)?.method === 'PATCH',
      );
      expect(JSON.parse(String((call?.[1] as RequestInit).body))).toMatchObject({
        healthPercent: 0,
      });
    });
  });

  it('requires confirmation before archive and removes the active drone selection after archive', async () => {
    let archived = false;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones' && init?.method === undefined)
        return Promise.resolve(archived ? [] : [drone]);
      if (path === '/batteries') return Promise.resolve(archived ? [] : [battery]);
      if (path === '/drones/1' && init?.method === 'DELETE') {
        archived = true;
        return Promise.resolve({ ...drone, archived: true });
      }
      return Promise.resolve(undefined);
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Lưu trữ Survey drone' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Lưu trữ Survey drone?');
    expect(
      request.mock.calls.some(
        ([path, init]) =>
          path === '/drones/1' && (init as RequestInit | undefined)?.method === 'DELETE',
      ),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ drone' }));
    expect(await screen.findByText('Chưa có drone')).toBeInTheDocument();
    expect(screen.getByText('Chọn một drone')).toBeInTheDocument();
  });

  it('requires confirmation before archiving a battery and refreshes its list', async () => {
    let archived = false;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones') return Promise.resolve([drone]);
      if (path === '/batteries') return Promise.resolve(archived ? [] : [battery]);
      if (path === '/batteries/20' && init?.method === 'DELETE') {
        archived = true;
        return Promise.resolve({ ...battery, archived: true });
      }
      return Promise.resolve(undefined);
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Lưu trữ Main battery' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Lưu trữ Main battery?');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ pin' }));

    expect(await screen.findByText('Drone này chưa có pin')).toBeInTheDocument();
  });

  it('keeps the drone form open with its values when the save mutation fails', async () => {
    respondWith([], []);
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones' && init?.method === undefined) return Promise.resolve([]);
      if (path === '/batteries') return Promise.resolve([]);
      if (path === '/drones' && init?.method === 'POST') {
        return Promise.reject(
          new ApiClientError('raw failure', {
            code: 'SERVER_ERROR',
            correlationId: null,
            status: 500,
          }),
        );
      }
      return Promise.resolve(undefined);
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Thêm drone' }));
    fireEvent.change(screen.getByLabelText('Tên drone'), { target: { value: 'Keep this draft' } });
    fireEvent.change(screen.getByLabelText('Mẫu đang hoạt động trong danh mục'), {
      target: { value: '10' },
    });
    fireEvent.click(submitButton('Thêm drone'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Dịch vụ tạm thời không khả dụng.');
    expect(screen.getByRole('dialog', { name: 'Thêm drone' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tên drone')).toHaveValue('Keep this draft');
    expect(screen.queryByText('raw failure')).not.toBeInTheDocument();
  });

  it('keeps the battery form open with its values when the save mutation fails', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones') return Promise.resolve([drone]);
      if (path === '/batteries') return Promise.resolve([battery]);
      if (path === '/batteries/20' && init?.method === 'PATCH') {
        return Promise.reject(
          new ApiClientError('raw battery failure', {
            code: 'SERVER_ERROR',
            correlationId: null,
            status: 500,
          }),
        );
      }
      return Promise.resolve(undefined);
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa Main battery' }));
    fireEvent.change(screen.getByLabelText('Tên/Nhãn pin'), {
      target: { value: 'Unsaved battery draft' },
    });
    fireEvent.click(submitButton('Lưu pin'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Dịch vụ tạm thời không khả dụng.');
    expect(screen.getByRole('dialog', { name: 'Chỉnh sửa Main battery' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tên/Nhãn pin')).toHaveValue('Unsaved battery draft');
    expect(screen.queryByText('raw battery failure')).not.toBeInTheDocument();
  });

  it('keeps archive confirmation open when the mutation fails', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/drone-models') return Promise.resolve([model]);
      if (path === '/drones' && init?.method === undefined) return Promise.resolve([drone]);
      if (path === '/batteries') return Promise.resolve([battery]);
      if (path === '/drones/1' && init?.method === 'DELETE') {
        return Promise.reject(
          new ApiClientError('raw archive failure', {
            code: 'CONFLICT',
            correlationId: null,
            status: 409,
          }),
        );
      }
      return Promise.resolve(undefined);
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Lưu trữ Survey drone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ drone' }));

    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'Thay đổi này xung đột với dữ liệu hiện tại.',
    );
    expect(screen.queryByText('raw archive failure')).not.toBeInTheDocument();
  });

  it('renders archived inventory as read-only with explicit lifecycle labels', async () => {
    const archivedDrone = { ...drone, archived: true };
    const archivedBattery = { ...battery, archived: true };
    respondWith([archivedDrone], [archivedBattery]);
    renderPage();

    const detail = await screen.findByRole('region', { name: 'Survey drone' });
    await waitFor(() => expect(within(detail).getAllByText('Đã lưu trữ')).toHaveLength(2));
    expect(within(detail).getByRole('button', { name: 'Chỉnh sửa Survey drone' })).toBeDisabled();
    expect(within(detail).getByRole('button', { name: 'Lưu trữ Survey drone' })).toBeDisabled();
    expect(within(detail).getByRole('button', { name: 'Thêm pin' })).toBeDisabled();
    expect(within(detail).getByRole('button', { name: 'Chỉnh sửa Main battery' })).toBeDisabled();
  });
});
