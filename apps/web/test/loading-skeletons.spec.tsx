import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CollectionSkeleton, DetailSkeleton } from '@web/components/shared/loading-skeletons';

describe('shared loading skeletons', () => {
  it('announces collection loading once and exposes no focusable controls', () => {
    const { container } = render(<CollectionSkeleton label="Loading records" />);
    expect(screen.getByRole('status', { name: 'Loading records' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading records' })).toHaveClass(
      'motion-state-enter',
    );
    expect(container.querySelector('button, a, input, select, textarea')).toBeNull();
    expect(container.querySelector('.motion-reduce\\:animate-none')).not.toBeNull();
  });

  it('reserves stable detail and map regions', () => {
    const { container } = render(<DetailSkeleton label="Loading route" withMap />);
    expect(screen.getByRole('status', { name: 'Loading route' })).toBeInTheDocument();
    expect(container.querySelector('.min-h-80')).not.toBeNull();
  });
});
