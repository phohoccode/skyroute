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
      screen.getByRole('heading', {
        name: 'Hỗ trợ lập kế hoạch, không thay thế quyết định của người vận hành',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/không thay thế quy trình vận hành, không phê duyệt chuyến bay/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/không đồng nghĩa chuyến bay chắc chắn an toàn/i)).toBeInTheDocument();
    expect(screen.getByText(/có thể được cập nhật chậm hoặc không đầy đủ/i)).toBeInTheDocument();
  });

  it('exports descriptive landing metadata', () => {
    expect(metadata.title).toBe('SkyRoute - Lập kế hoạch và đánh giá chuyến bay drone');
    expect(metadata.description).toMatch(/lộ trình, kiểm tra pin, thời tiết, địa hình/i);
  });
});
