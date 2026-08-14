import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FlightPlanTemplateReportDialog } from '@web/features/flight-plan-templates/components/flight-plan-template-report-dialog';
import { AdminTemplateModerationDetailPage } from '@web/features/admin/components/admin-template-moderation-detail-page';
import { AdminTemplateModerationPage } from '@web/features/admin/components/admin-template-moderation-page';

const request = vi.fn();
const replace = vi.fn();
let search = new URLSearchParams();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request,
    state: { status: 'authenticated', user: { id: 'user-2', role: 'USER' } },
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => search,
}));

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('flight plan template report and moderation UI', () => {
  beforeEach(() => {
    request.mockReset();
    replace.mockReset();
    search = new URLSearchParams();
  });

  it('validates OTHER, locks submit, and sends only the report allowlist', async () => {
    request.mockResolvedValue({
      createdAt: '2026-08-14T00:00:00.000Z',
      id: 'report-1',
      status: 'OPEN',
    });
    renderWithQuery(<FlightPlanTemplateReportDialog templateId="template-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Báo cáo' }));
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'OTHER' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }));
    expect(await screen.findByText('Hãy mô tả lý do.')).toBeInTheDocument();
    expect(screen.getByLabelText('Lý do')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText('Chi tiết')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Chi tiết')).toHaveAttribute(
      'aria-describedby',
      'report-template-1-details-error',
    );
    fireEvent.change(screen.getByLabelText('Chi tiết'), {
      target: { value: '<script>alert(1)</script>' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const [path, options] = request.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/flight-plan-templates/template-1/reports');
    expect(JSON.parse(String(options.body))).toEqual({
      details: '<script>alert(1)</script>',
      reason: 'OTHER',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Đã gửi báo cáo');
  });

  it('renders grouped admin reports without exposing email and opens an audited action dialog', async () => {
    request.mockResolvedValue({
      items: [
        {
          createdAt: '2026-08-14T00:00:00.000Z',
          details: 'Plain text evidence',
          id: 'report-1',
          moderatorNote: null,
          openReportCount: 2,
          reason: 'SPAM',
          reporter: { displayName: 'Nguyễn A', id: 'user-2' },
          resolutionAction: null,
          resolutionReason: null,
          resolvedAt: null,
          status: 'OPEN',
          targetAvailable: true,
          targetChanged: false,
          targetId: 'template-1',
          targetName: 'Tuyến khảo sát',
          targetStatus: 'PUBLISHED',
          targetType: 'TEMPLATE',
          targetUpdatedAt: '2026-08-14T00:00:00.000Z',
        },
      ],
      page: 1,
      pageSize: 25,
      total: 1,
      totalPages: 1,
    });
    renderWithQuery(<AdminTemplateModerationPage />);
    expect(await screen.findByText('Tuyến khảo sát')).toBeInTheDocument();
    expect(screen.getByText('Đang chờ xử lý')).toBeInTheDocument();
    expect(screen.getByText('Đã phát hành')).toBeInTheDocument();
    expect(screen.queryByText('Chưa xác định')).not.toBeInTheDocument();
    expect(screen.getByText(/2 báo cáo đang mở/)).toBeInTheDocument();
    expect(screen.getByText(/Nội dung rác · 2 báo cáo đang mở/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('SPAM');
    expect(document.body.textContent).not.toContain('@');
    const hideButton = screen.getByRole('button', { name: 'Ẩn nội dung' });
    expect(hideButton).toHaveClass('bg-caution');
    fireEvent.click(hideButton);
    expect(screen.getByRole('dialog')).toHaveTextContent('nhật ký kiểm toán');
    expect(screen.getByRole('textbox', { name: 'Ghi chú nội bộ' })).toHaveClass('min-h-24');
    expect(screen.getByRole('button', { name: 'Ẩn nội dung' })).toHaveClass('bg-caution');
  });

  it('presents report reasons as readable labels on the admin detail page', async () => {
    request.mockResolvedValue({
      createdAt: '2026-08-14T00:00:00.000Z',
      details: 'Plain text evidence',
      id: 'report-1',
      moderatorNote: null,
      openReportCount: 1,
      reason: 'MISLEADING_INFORMATION',
      reporter: { displayName: 'Nguyễn A', id: 'user-2' },
      resolutionAction: null,
      resolutionReason: null,
      resolvedAt: null,
      status: 'OPEN',
      targetAvailable: true,
      targetChanged: false,
      targetId: 'template-1',
      targetName: 'Tuyến khảo sát',
      targetStatus: 'PUBLISHED',
      targetType: 'TEMPLATE',
      targetUpdatedAt: '2026-08-14T00:00:00.000Z',
    });

    renderWithQuery(<AdminTemplateModerationDetailPage reportId="report-1" />);

    expect(await screen.findByText('Thông tin gây hiểu nhầm')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('MISLEADING_INFORMATION');
  });
});
