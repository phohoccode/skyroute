import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FlightLogDetailPage } from '@web/features/flight-logs/components/flight-log-detail-page';
import { FlightLogAnalysisSelector } from '@web/features/flight-logs/components/flight-log-analysis-selector';
import { FlightLogListPage } from '@web/features/flight-logs/components/flight-log-list-page';
import type { FlightLog, FlightLogDetail } from '@web/features/flight-logs/types';
import { ApiClientError } from '@web/features/auth/api/api-client';

const request = vi.fn();
const push = vi.fn();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request, state: { status: 'authenticated' } }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push, replace: vi.fn() }),
}));

const baseLog: FlightLog = {
  actual: {
    batteryConsumedPercent: '20.00',
    batteryEndPercent: '80.00',
    batteryStartPercent: '100.00',
    distanceMeters: '0.000',
    durationSeconds: '120.000',
    endedAt: '2026-07-21T11:02:00.000Z',
    startedAt: '2026-07-21T11:00:00.000Z',
  },
  analysisId: 'analysis-1',
  createdAt: '2026-07-21T12:00:00.000Z',
  flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
  flightPlanId: 'plan-1',
  id: 'log-1',
  notes: null,
  predictionAvailable: true,
  predictionSelectionSource: 'READY_PROVENANCE',
  predictionSnapshot: {
    analysisCompletedAt: '2026-07-20T11:00:00.000Z',
    analysisId: 'analysis-1',
    batteryFormulaVersion: 'battery-formula-mvp-v1',
    inputHash: 'snapshot-hash',
    predictedBatteryConsumptionPercent: '25.00',
    predictedBatteryRemainingPercent: '75.00',
    predictedDistanceMeters: '10.000',
    predictedDurationSeconds: '100.000',
    routeVersion: 3,
    ruleVersion: 'safety-rule-mvp-v1',
    version: 'flight-log-prediction-mvp-v1',
  },
  processing: {
    completedAt: '2026-07-21T12:01:00.000Z',
    failureCode: null,
    revision: 1,
    startedAt: '2026-07-21T12:00:30.000Z',
    status: 'COMPLETED',
    summary: { processingVersion: 'flight-log-processing-mvp-v1', rowsNormalized: 2 },
  },
  quality: {
    notes: null,
    reasonCode: 'USER_CONFIRMATION_REQUIRED',
    source: 'SYSTEM',
    status: 'INCOMPLETE',
    updatedAt: '2026-07-21T12:01:00.000Z',
  },
  securityScan: {
    assurance: 'LIVE_ANTIVIRUS',
    completedAt: '2026-07-21T12:00:20.000Z',
    parsingStarted: true,
    reasonCode: 'MALWARE_NOT_DETECTED',
    retryAvailable: false,
    startedAt: '2026-07-21T12:00:10.000Z',
    status: 'CLEAN',
  },
  sourceType: 'CSV_UPLOAD',
  title: 'Harbor flight 21 July',
  updatedAt: '2026-07-21T12:01:00.000Z',
};

const detailLog: FlightLogDetail = {
  ...baseLog,
  confirmationEligibility: { primaryReason: null, reasons: [], status: 'ELIGIBLE' },
  metrics: [
    {
      absoluteError: '10.000',
      actualValue: '0.000',
      calculationVersion: 'prediction-metric-mvp-v1',
      code: 'DISTANCE',
      percentageError: null,
      predictedValue: '10.000',
      qualityEligible: false,
      status: 'UNDEFINED_PERCENTAGE',
      unit: 'meters',
    },
  ],
  readyForConfirmation: true,
  sampleCount: 2,
  sourceFile: {
    checksumPrefix: 'abcdef123456',
    filename: 'harbor-flight.csv',
    schemaVersion: 'flight-log-schema-mvp-v1',
    sizeBytes: 492,
    uploadedAt: '2026-07-21T12:00:00.000Z',
  },
  validationSummary: {
    issueCounts: {},
    rowCount: 2,
    schemaVersion: 'flight-log-csv-mvp-v1',
    validatorVersion: 'flight-log-csv-validator-mvp-v1',
    warningCount: 0,
  },
};

function renderPage(children: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{children}</QueryClientProvider>),
  };
}

describe('Flight Log pages', () => {
  beforeEach(() => {
    push.mockReset();
    request.mockReset();
  });

  it('keeps the analysis selector disabled until a Flight Plan is selected', () => {
    renderPage(<FlightLogAnalysisSelector flightPlanId="" onChange={vi.fn()} value="" />);

    expect(screen.getByLabelText('Kết quả phân tích để so sánh')).toBeDisabled();
    expect(
      screen.getByText('Chọn kế hoạch bay trước để xem các kết quả phân tích có thể sử dụng.'),
    ).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  });

  it('shows an inline analysis-options error and retries the same plan safely', async () => {
    request.mockRejectedValue(new Error('provider unavailable'));
    renderPage(<FlightLogAnalysisSelector flightPlanId="plan-1" onChange={vi.fn()} value="" />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể tải kết quả phân tích. Hãy thử lại.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });

  it('requires an explicit choice when multiple valid analyses are available', async () => {
    const onChange = vi.fn();
    request.mockResolvedValue({
      flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
      items: [
        {
          analysisId: '42',
          completedAt: '2026-07-20T11:00:00.000Z',
          createdAt: '2026-07-20T10:00:00.000Z',
          predictedMetricsAvailable: true,
          reasonCodes: [],
          recommended: true,
          routeVersion: 3,
          selectable: true,
          status: 'COMPLETED',
        },
        {
          analysisId: '41',
          completedAt: '2026-07-19T11:00:00.000Z',
          createdAt: '2026-07-19T10:00:00.000Z',
          predictedMetricsAvailable: true,
          reasonCodes: [],
          recommended: false,
          routeVersion: 3,
          selectable: true,
          status: 'COMPLETED',
        },
        {
          analysisId: '40',
          completedAt: '2026-07-18T11:00:00.000Z',
          createdAt: '2026-07-18T10:00:00.000Z',
          predictedMetricsAvailable: true,
          reasonCodes: ['ANALYSIS_ROUTE_VERSION_MISMATCH'],
          recommended: false,
          routeVersion: 2,
          selectable: false,
          status: 'COMPLETED',
        },
      ],
    });
    renderPage(<FlightLogAnalysisSelector flightPlanId="plan-1" onChange={onChange} value="" />);

    const selector = await screen.findByLabelText('Kết quả phân tích để so sánh');
    await waitFor(() => expect(selector).toBeEnabled());
    expect(selector).toHaveValue('');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders server-driven list filters and explicit quality and processing states', async () => {
    request.mockResolvedValue({ items: [baseLog], page: 1, pageSize: 20, total: 1 });
    renderPage(<FlightLogListPage />);

    expect((await screen.findAllByText('Harbor flight 21 July')).length).toBe(2);
    expect(
      screen.getByText('Chất lượng: Chưa hoàn chỉnh').closest('[data-variant]'),
    ).toHaveAttribute('data-variant', 'warning');
    expect(screen.getByText('Xử lý: Hoàn thành').closest('[data-variant]')).toHaveAttribute(
      'data-variant',
      'success',
    );
    expect(
      screen.getByText('Bảo mật: Không phát hiện mã độc').closest('[data-variant]'),
    ).toHaveAttribute('data-variant', 'success');
    expect(screen.getByRole('option', { name: 'Thủ công' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tải lên CSV' })).toBeInTheDocument();
    expect(screen.getAllByText('Thời lượng: 2 phút').length).toBeGreaterThan(0);
    expect(screen.queryByText(/120\.000 seconds/)).not.toBeInTheDocument();
    const detailLink = screen.getByRole('link', { name: 'Xem chi tiết' });
    expect(detailLink.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.change(screen.getByLabelText('Tìm nhật ký chuyến bay'), {
      target: { value: 'harbor' },
    });

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-logs?page=1&pageSize=20&search=harbor',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
  });

  it.each([
    ['Thêm nhật ký thủ công', 'Thêm nhật ký chuyến bay thủ công'],
    ['Nhập từ tệp CSV', 'Tải lên CSV nhật ký chuyến bay'],
  ])('returns focus to the %s trigger after closing its editor', async (triggerName, heading) => {
    request.mockImplementation((path: string) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({ items: [], page: 1, pageSize: 100, total: 0, totalPages: 1 });
      if (path === '/flight-logs/csv-schema')
        return Promise.resolve({
          maxFileBytes: 1_048_576,
          requiredHeaders: ['timestamp'],
          version: 'flight-log-csv-mvp-v1',
        });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage />);
    const trigger = screen.getByRole('button', { name: triggerName });

    fireEvent.click(trigger);
    expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('loads analysis options from the selected plan and never asks for a raw analysis ID', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [{ id: 'plan-1', name: 'Harbor survey' }],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      if (path === '/flight-plans/plan-1/analyses/options')
        return Promise.resolve({
          flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
          items: [
            {
              analysisId: '42',
              completedAt: '2026-07-20T11:00:00.000Z',
              createdAt: '2026-07-20T10:00:00.000Z',
              predictedMetricsAvailable: true,
              reasonCodes: [],
              recommended: true,
              routeVersion: 3,
              selectable: true,
              status: 'COMPLETED',
            },
          ],
        });
      if (path === '/flight-logs' && init?.method === 'POST') return Promise.resolve(baseLog);
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage initialEditor="manual" />);

    const planSelect = await screen.findByLabelText('Kế hoạch bay');
    await screen.findByRole('option', { name: 'Harbor survey' });
    fireEvent.change(planSelect, {
      target: { value: 'plan-1' },
    });
    const selector = await screen.findByLabelText('Kết quả phân tích để so sánh');
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plans/plan-1/analyses/options',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    await waitFor(() => expect(selector).toHaveValue('42'));
    expect(screen.queryByText(/Tham chiếu phân tích/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Morning log' } });
    fireEvent.change(screen.getByLabelText('Bắt đầu lúc'), {
      target: { value: '2026-07-21T11:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo nhật ký thủ công' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-logs',
        expect.objectContaining({
          body: expect.stringContaining('"analysisId":"42"'),
          method: 'POST',
        }),
      ),
    );
  });

  it('clears stale analysis selection when the Flight Plan changes', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [
            { id: 'plan-1', name: 'Harbor survey' },
            { id: 'plan-2', name: 'River survey' },
          ],
          page: 1,
          pageSize: 100,
          total: 2,
          totalPages: 1,
        });
      const planId = path.includes('plan-1') ? 'plan-1' : 'plan-2';
      if (path === `/flight-plans/${planId}/analyses/options`)
        return Promise.resolve({
          flightPlan: { id: planId, name: 'Plan', routeVersion: 1 },
          items: [
            {
              analysisId: planId === 'plan-1' ? '11' : '22',
              completedAt: '2026-07-20T11:00:00.000Z',
              createdAt: '2026-07-20T10:00:00.000Z',
              predictedMetricsAvailable: true,
              reasonCodes: [],
              recommended: false,
              routeVersion: 1,
              selectable: true,
              status: 'COMPLETED',
            },
          ],
        });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage initialEditor="manual" />);
    const plan = await screen.findByLabelText('Kế hoạch bay');
    const selector = screen.getByLabelText('Kết quả phân tích để so sánh');
    await screen.findByRole('option', { name: 'Harbor survey' });
    await screen.findByRole('option', { name: 'River survey' });

    fireEvent.change(plan, { target: { value: 'plan-1' } });
    await waitFor(() => expect(selector).toHaveValue('11'));
    fireEvent.change(plan, { target: { value: 'plan-2' } });
    expect(selector).toHaveValue('');
    await waitFor(() => expect(selector).toHaveValue('22'));
    expect(screen.queryByRole('option', { name: /11/ })).not.toBeInTheDocument();
  });

  it('keeps numeric and cross-field manual-log validation inline without calling the API', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [{ id: 'plan-1', name: 'Harbor survey' }],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      if (path === '/flight-plans/plan-1/analyses/options')
        return Promise.resolve({
          flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
          items: [],
        });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage initialEditor="manual" />);

    await screen.findByRole('option', { name: 'Harbor survey' });
    fireEvent.change(screen.getByLabelText('Kế hoạch bay'), { target: { value: 'plan-1' } });
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Manual log' } });
    fireEvent.change(screen.getByLabelText('Bắt đầu lúc'), {
      target: { value: '2026-07-21T12:00' },
    });
    fireEvent.change(screen.getByLabelText('Kết thúc lúc'), {
      target: { value: '2026-07-21T11:00' },
    });
    fireEvent.change(screen.getByLabelText('Quãng đường thực tế (mét)'), {
      target: { value: '-1' },
    });
    fireEvent.change(screen.getByLabelText('Pin lúc bắt đầu (%)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Pin lúc kết thúc (%)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo nhật ký thủ công' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Kết thúc lúc')).toHaveAttribute('aria-invalid', 'true'),
    );
    expect(screen.getByLabelText('Quãng đường thực tế (mét)')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText('Pin lúc kết thúc (%)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('heading', { name: 'Hãy kiểm tra các mục sau:' })).toBeInTheDocument();
    expect(
      request.mock.calls.some(([path, init]) => path === '/flight-logs' && init?.method === 'POST'),
    ).toBe(false);
  });

  it('validates, replaces, and uploads a CSV only after explicit submission', async () => {
    let resolveUpload:
      | ((value: {
          flightLogId: string;
          nextStep: 'SECURITY_SCAN_PENDING';
          scan: { status: 'QUARANTINED' };
          sourceFileId: string;
          statusUrl: string;
        }) => void)
      | undefined;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [{ id: 'plan-1', name: 'Harbor survey' }],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      if (path === '/flight-logs/csv-schema')
        return Promise.resolve({
          maxFileBytes: 1_048_576,
          requiredHeaders: ['timestamp', 'latitude'],
          version: 'flight-log-csv-mvp-v1',
        });
      if (path === '/flight-plans/plan-1/analyses/options')
        return Promise.resolve({
          flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
          items: [],
        });
      if (path === '/flight-logs/upload' && init?.method === 'POST')
        return new Promise((resolve) => {
          resolveUpload = resolve;
        });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage />);
    await screen.findByText('Chưa có nhật ký chuyến bay');

    fireEvent.click(screen.getByRole('button', { name: 'Nhập từ tệp CSV' }));
    await screen.findByRole('option', { name: 'Harbor survey' });
    fireEvent.change(screen.getByLabelText('Kế hoạch bay'), { target: { value: 'plan-1' } });
    const invalid = new File(['not csv'], 'flight.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('Chọn tệp CSV'), { target: { files: [invalid] } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tệp này không đúng định dạng. Hãy chọn tệp CSV.',
    );

    const csv = new File(['timestamp,latitude\n0,10.7'], 'flight.csv', { type: 'text/csv' });
    fireEvent.drop(screen.getByTestId('file-dropzone'), {
      dataTransfer: {
        files: [csv],
        items: [{ kind: 'file', type: csv.type }],
        types: ['Files'],
      },
    });
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('flight.csv');
    expect(request).not.toHaveBeenCalledWith('/flight-logs/upload', expect.anything());

    fireEvent.change(screen.getByLabelText('Thay tệp'), { target: { files: [invalid] } });
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('flight.csv');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tệp này không đúng định dạng. Hãy chọn tệp CSV.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Xem lại thông tin nhập' }));
    expect(
      await screen.findByRole('heading', { name: 'Kiểm tra trước khi tạo nhật ký' }),
    ).toBeVisible();
    expect(request).not.toHaveBeenCalledWith('/flight-logs/upload', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Tạo nhật ký và bắt đầu xử lý' }));
    expect(await screen.findByRole('button', { name: 'Đang tải tệp CSV lên...' })).toBeDisabled();
    const uploadCall = request.mock.calls.find(([path]) => path === '/flight-logs/upload');
    expect(uploadCall?.[1]?.body).toBeInstanceOf(FormData);
    expect((uploadCall?.[1]?.body as FormData).get('file')).toBe(csv);

    resolveUpload?.({
      flightLogId: 'log-uploaded',
      nextStep: 'SECURITY_SCAN_PENDING',
      scan: { status: 'QUARANTINED' },
      sourceFileId: 'source-1',
      statusUrl: '/flight-logs/log-uploaded',
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/flight-logs/log-uploaded'));
  });

  it('keeps the selected CSV and displays a safe upload error for retry', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [{ id: 'plan-1', name: 'Harbor survey' }],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      if (path === '/flight-logs/csv-schema')
        return Promise.resolve({
          maxFileBytes: 1_048_576,
          requiredHeaders: ['timestamp'],
          version: 'flight-log-csv-mvp-v1',
        });
      if (path === '/flight-plans/plan-1/analyses/options')
        return Promise.resolve({
          flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
          items: [],
        });
      if (path === '/flight-logs/upload' && init?.method === 'POST')
        return Promise.reject(
          new ApiClientError('raw upstream payload', {
            code: 'RATE_LIMIT_EXCEEDED',
            correlationId: 'upload-rate-limit',
            status: 429,
          }),
        );
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage initialEditor="upload" />);
    await screen.findByRole('option', { name: 'Harbor survey' });
    fireEvent.change(screen.getByLabelText('Kế hoạch bay'), { target: { value: 'plan-1' } });
    const csv = new File(['timestamp\n0'], 'retry.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText('Chọn tệp CSV'), { target: { files: [csv] } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại thông tin nhập' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo nhật ký và bắt đầu xử lý' }));

    expect(await screen.findByRole('alert')).not.toHaveTextContent('raw upstream payload');
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('retry.csv');
    expect(screen.getByRole('button', { name: 'Tạo nhật ký và bắt đầu xử lý' })).toBeEnabled();
  });

  it('renders server-calculated metrics, safe source metadata, and confirmation without client recalculation', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs/log-1/confirm' && init?.method === 'POST')
        return Promise.resolve(baseLog);
      return Promise.resolve(detailLog);
    });
    const { client } = renderPage(<FlightLogDetailPage id="log-1" />);
    expect(await screen.findByText('2 phút')).toBeInTheDocument();

    expect(await screen.findByText('Không xác định (giá trị thực tế bằng 0)')).toBeInTheDocument();
    expect(screen.queryByText(/Infinity/i)).not.toBeInTheDocument();
    expect(screen.getByText('abcdef123456...')).toBeInTheDocument();
    expect(screen.queryByText(/object key|bucket/i)).not.toBeInTheDocument();
    expect(screen.getByText(/không tự động thay đổi công thức tính\s+pin/i)).toBeInTheDocument();

    const invalidate = vi.spyOn(client, 'invalidateQueries');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-logs/log-1/confirm', { method: 'POST' }),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['flight-plan-templates', 'list', 'public'],
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['flight-plan-templates', 'detail'],
    });
  });

  it('explains a missing analysis and relinks an existing log without re-uploading actual data', async () => {
    const unlinked: FlightLogDetail = {
      ...detailLog,
      analysisId: null,
      confirmationEligibility: {
        primaryReason: 'MISSING_ANALYSIS',
        reasons: ['MISSING_ANALYSIS'],
        status: 'BLOCKED',
      },
      metrics: [],
      predictionAvailable: false,
      predictionSelectionSource: 'NONE',
      predictionSnapshot: null,
      readyForConfirmation: false,
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs/log-1' && init?.method === 'PATCH')
        return Promise.resolve(baseLog);
      if (path === '/flight-logs/log-1') return Promise.resolve(unlinked);
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [{ id: 'plan-1', name: 'Harbor survey' }],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      if (path === '/flight-plans/plan-1/analyses/options')
        return Promise.resolve({
          flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
          items: [
            {
              analysisId: '42',
              completedAt: '2026-07-20T11:00:00.000Z',
              createdAt: '2026-07-20T10:00:00.000Z',
              predictedMetricsAvailable: true,
              reasonCodes: [],
              recommended: true,
              routeVersion: 3,
              selectable: true,
              status: 'COMPLETED',
            },
          ],
        });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogDetailPage id="log-1" />);

    expect(await screen.findByText('Chưa có kết quả dự đoán để so sánh')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Thay đổi liên kết' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Kết quả phân tích để so sánh')).toHaveValue('42'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu liên kết' }));

    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, init]) => path === '/flight-logs/log-1' && init?.method === 'PATCH',
      );
      expect(call).toBeDefined();
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({
        analysisId: '42',
        flightPlanId: 'plan-1',
      });
    });
    expect(request).not.toHaveBeenCalledWith('/flight-logs/upload', expect.anything());
  });

  it('keeps an ownership-hidden Flight Log response as a non-retryable 404', async () => {
    request.mockRejectedValue(
      new ApiClientError('resource belongs to another owner', {
        code: 'FLIGHT_LOG_NOT_FOUND',
        correlationId: 'flight-log-404',
        status: 404,
      }),
    );
    renderPage(<FlightLogDetailPage id="foreign-log" />);
    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy nhật ký chuyến bay' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/another owner/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /thử lại/i })).not.toBeInTheDocument();
  });

  it('renders an infected upload as rejected without raw preview or false processing success', async () => {
    request.mockResolvedValue({
      ...detailLog,
      processing: null,
      readyForConfirmation: false,
      securityScan: {
        assurance: 'LIVE_ANTIVIRUS',
        completedAt: '2026-07-21T12:00:20.000Z',
        parsingStarted: false,
        reasonCode: 'FLIGHT_LOG_MALWARE_DETECTED',
        retryAvailable: false,
        startedAt: '2026-07-21T12:00:10.000Z',
        status: 'INFECTED',
      },
    });
    renderPage(<FlightLogDetailPage id="log-1" />);

    expect(await screen.findByRole('heading', { name: 'Quét bảo mật' })).toBeInTheDocument();
    expect(
      screen.getByText('Tệp không thể được sử dụng').closest('[data-variant]'),
    ).toHaveAttribute('data-variant', 'critical');
    expect(screen.getByText(/phát hiện nội dung không an toàn trong tệp/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /tải xuống|xem trước/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/raw scanner|object key|bucket/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tải tệp khác lên' })).toHaveAttribute(
      'href',
      '/flight-logs?upload=1',
    );
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  });

  it('announces a quarantined upload without claiming processing success', async () => {
    request.mockResolvedValue({
      ...detailLog,
      processing: null,
      readyForConfirmation: false,
      securityScan: {
        assurance: 'UNAVAILABLE',
        completedAt: null,
        parsingStarted: false,
        reasonCode: null,
        retryAvailable: false,
        startedAt: null,
        status: 'QUARANTINED',
      },
    });
    renderPage(<FlightLogDetailPage id="log-1" />);

    expect(await screen.findByRole('heading', { name: 'Quét bảo mật' })).toBeInTheDocument();
    expect(screen.getByText('Đang cách ly').closest('[data-variant]')).toHaveAttribute(
      'data-variant',
      'warning',
    );
    expect(screen.getByText(/đang được cách ly để chờ quét bảo mật/i)).toBeInTheDocument();
    expect(screen.queryByText(/hoàn thành xử lý/i)).not.toBeInTheDocument();
  });

  it('distinguishes live antivirus, test-scanner, and legacy scan assurance', async () => {
    request.mockResolvedValueOnce(detailLog);
    const { unmount } = renderPage(<FlightLogDetailPage id="log-live" />);
    expect(await screen.findByText('Không phát hiện mã độc')).toBeInTheDocument();
    expect(screen.getByText('Tệp đã được kiểm tra và có thể tiếp tục xử lý.')).toBeInTheDocument();
    unmount();

    request.mockResolvedValueOnce({
      ...detailLog,
      securityScan: { ...detailLog.securityScan!, assurance: 'TEST_SCANNER' },
    });
    const testScanner = renderPage(<FlightLogDetailPage id="log-test" />);
    expect(await screen.findByText('Đã kiểm tra bằng bộ quét thử nghiệm')).toBeInTheDocument();
    expect(screen.getByText(/không phải phần mềm chống mã độc thực tế/i)).toBeInTheDocument();
    expect(screen.queryByText('DETERMINISTIC_TEST')).not.toBeInTheDocument();
    testScanner.unmount();

    request.mockResolvedValueOnce({
      ...detailLog,
      securityScan: {
        ...detailLog.securityScan!,
        assurance: 'LEGACY_TRUSTED',
        status: 'LEGACY_TRUSTED',
      },
    });
    renderPage(<FlightLogDetailPage id="log-legacy" />);
    expect(await screen.findByText('Tệp được tin cậy theo quy trình cũ')).toBeInTheDocument();
  });

  it('maps processing and CSV issue codes without exposing backend diagnostics', async () => {
    request.mockResolvedValue({
      ...detailLog,
      processing: {
        ...detailLog.processing!,
        failureCode: 'database_password=secret',
        status: 'FAILED',
      },
      validationSummary: {
        ...detailLog.validationSummary,
        issueCounts: { CSV_GPS_JUMP_SUSPECTED: 1 },
        warningCount: 1,
      },
    });
    renderPage(<FlightLogDetailPage id="log-1" />);

    expect(
      await screen.findByText('Không thể hoàn tất xử lý tệp. Hãy kiểm tra dữ liệu và thử lại.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dữ liệu vị trí có thay đổi bất thường/)).toBeInTheDocument();
    expect(screen.queryByText('database_password=secret')).not.toBeInTheDocument();
    expect(screen.queryByText('CSV_GPS_JUMP_SUSPECTED')).not.toBeInTheDocument();
  });

  it('retries a failed list request without showing an empty state during initial loading', async () => {
    request
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0 });
    renderPage(<FlightLogListPage />);

    expect(screen.queryByText('Chưa có nhật ký chuyến bay')).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể tải nhật ký chuyến bay. Hãy thử lại.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Chưa có nhật ký chuyến bay')).toBeVisible();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('keeps manual form values when creation fails', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs?page=1&pageSize=20')
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0 });
      if (path === '/flight-plans?page=1&pageSize=100')
        return Promise.resolve({
          items: [{ id: 'plan-1', name: 'Harbor survey' }],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      if (path === '/flight-plans/plan-1/analyses/options')
        return Promise.resolve({
          flightPlan: { id: 'plan-1', name: 'Harbor survey', routeVersion: 3 },
          items: [],
        });
      if (path === '/flight-logs' && init?.method === 'POST')
        return Promise.reject(new Error('database unavailable'));
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogListPage initialEditor="manual" />);

    await screen.findByRole('option', { name: 'Harbor survey' });
    fireEvent.change(screen.getByLabelText('Kế hoạch bay'), { target: { value: 'plan-1' } });
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Nhật ký giữ lại' } });
    fireEvent.change(screen.getByLabelText('Bắt đầu lúc'), {
      target: { value: '2026-07-21T12:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo nhật ký thủ công' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể tạo nhật ký chuyến bay thủ công. Hãy thử lại.',
    );
    expect(screen.getByLabelText('Tiêu đề')).toHaveValue('Nhật ký giữ lại');
    expect(screen.getByRole('heading', { name: 'Thêm nhật ký chuyến bay thủ công' })).toBeVisible();
  });

  it('keeps quality state and invalidation dialog unchanged when mark-invalid fails', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-logs/log-1/mark-invalid' && init?.method === 'POST')
        return Promise.reject(new Error('write unavailable'));
      if (path === '/flight-logs/log-1') return Promise.resolve(detailLog);
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<FlightLogDetailPage id="log-1" />);

    await screen.findByText('Harbor flight 21 July');
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu không hợp lệ' }));
    const dialog = screen.getByRole('alertdialog', {
      name: 'Đánh dấu nhật ký chuyến bay không hợp lệ?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đánh dấu không hợp lệ' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Không thể đánh dấu nhật ký chuyến bay này không hợp lệ. Hãy thử lại.',
    );
    expect(screen.getByText('Chất lượng: Chưa hoàn chỉnh')).toBeVisible();
  });
});
