import { render, screen } from '@testing-library/react';
import { CheckCircle2 } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { StatusBadge } from '@web/components/status/status-badge';
import {
  resolveStatusPresentation,
  unknownStatusPresentation,
  type BadgeSemanticVariant,
} from '@web/components/status/status-presentation';

const variants: readonly BadgeSemanticVariant[] = [
  'critical',
  'danger',
  'inactive',
  'info',
  'neutral',
  'progress',
  'success',
  'warning',
];

describe('StatusBadge', () => {
  it.each(variants)('renders the %s semantic variant with visible text', (variant) => {
    render(<StatusBadge presentation={{ label: `Nhãn ${variant}`, variant }} />);

    const badge = screen.getByText(`Nhãn ${variant}`).closest('[data-variant]');
    expect(badge).toHaveAttribute('data-variant', variant);
    expect(badge).toHaveClass('border');
  });

  it('renders a visible prefix and a decorative icon without live-region semantics', () => {
    const { container } = render(
      <StatusBadge
        prefix="Trạng thái"
        presentation={{ icon: CheckCircle2, label: 'Hoàn thành', variant: 'success' }}
        size="md"
      />,
    );

    const badge = screen.getByText(/Trạng thái: Hoàn thành/).closest('[data-variant]');
    expect(badge).toHaveAttribute('data-size', 'md');
    expect(badge).not.toHaveAttribute('role', 'status');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps long labels wrappable instead of truncating status meaning', () => {
    render(
      <StatusBadge
        presentation={{
          label: 'Phát hiện tệp không an toàn và cần hành động ngay',
          variant: 'critical',
        }}
      />,
    );

    expect(screen.getByText(/Phát hiện tệp không an toàn/)).toHaveClass(
      'break-words',
      'whitespace-normal',
    );
    expect(screen.getByText(/Phát hiện tệp không an toàn/)).not.toHaveClass('whitespace-nowrap');
  });

  it.each([undefined, null, '', 'NEW_SERVER_VALUE'])(
    'uses a neutral Vietnamese fallback for %s',
    (value) => {
      expect(
        resolveStatusPresentation({ READY: { label: 'Sẵn sàng', variant: 'success' } }, value),
      ).toBe(unknownStatusPresentation);
    },
  );
});
