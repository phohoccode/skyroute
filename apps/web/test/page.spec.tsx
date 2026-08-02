import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import HomePage, { metadata } from '@web/app/page';

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ state: { status: 'anonymous' } }),
}));

describe('HomePage', () => {
  it('presents accurate product value, workflow, and public navigation', () => {
    const { container } = render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'SkyRoute' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Hiểu rõ kế hoạch trước khi bay' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Thiết lập lộ trình')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /tạo tài khoản/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /đăng nhập/i }).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(
      /guaranteed safe|autopilot|legal approval|real-time/i,
    );
  });

  it('states operational responsibility and limitations in visible content', () => {
    render(<HomePage />);

    expect(
      screen.getByRole('heading', { name: 'Hỗ trợ lập kế hoạch, không phải phê duyệt chuyến bay' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/không cung cấp tư vấn pháp lý, phê duyệt của cơ quan hàng không/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/không bảo đảm chuyến bay an toàn hoặc hợp pháp/i)).toBeInTheDocument();
    expect(screen.getByText(/có thể thiếu, trễ hoặc lỗi thời/i)).toBeInTheDocument();
  });

  it('exports descriptive landing metadata', () => {
    expect(metadata.title).toBe('Lập kế hoạch bay drone và đánh giá rủi ro');
    expect(metadata.description).toMatch(/lộ trình, pin, khu vực hạn chế, thời tiết, địa hình/i);
  });
});
