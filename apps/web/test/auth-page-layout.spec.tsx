import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AuthPageLayout } from '@web/features/auth/components/auth-page-layout';

describe('AuthPageLayout', () => {
  it('provides the shared responsive product and form regions', () => {
    render(
      <AuthPageLayout description="Mô tả biểu mẫu." heading="Tiêu đề biểu mẫu">
        <form aria-label="Biểu mẫu kiểm tra" />
      </AuthPageLayout>,
    );

    const shell = screen.getByTestId('auth-shell');
    const brandPanel = screen.getByRole('complementary');
    const formRegion = screen.getByRole('region', { name: 'Tiêu đề biểu mẫu' });

    expect(shell).toHaveClass(
      'min-h-[100svh]',
      'lg:grid',
      'lg:grid-cols-[minmax(0,1.05fr)_minmax(28rem,0.95fr)]',
    );
    expect(brandPanel).toHaveClass('hidden', 'lg:flex');
    expect(within(brandPanel).getByText('Lập kế hoạch theo tuyến bay')).toBeInTheDocument();
    const capabilities = within(brandPanel).getByRole('list', {
      name: 'Khả năng chính của SkyRoute',
    });
    expect(within(capabilities).getAllByRole('listitem')).toHaveLength(3);
    expect(
      Array.from(capabilities.querySelectorAll('svg')).every(
        (icon) => icon.getAttribute('aria-hidden') === 'true',
      ),
    ).toBe(true);
    expect(formRegion).toContainElement(screen.getByRole('form', { name: 'Biểu mẫu kiểm tra' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tiêu đề biểu mẫu');
  });

  it('renders the compact variant without changing the shared page structure', () => {
    render(
      <AuthPageLayout compact description="Mô tả." heading="Tạo tài khoản">
        <p>Nội dung đăng ký</p>
      </AuthPageLayout>,
    );

    expect(screen.getByTestId('auth-shell')).toBeInTheDocument();
    expect(screen.getByText('Nội dung đăng ký')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Về trang chủ SkyRoute' })).toHaveLength(2);
  });
});
