import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomePage from '@web/app/page';

describe('HomePage', () => {
  it('renders the current SkyRoute foundation page', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'SkyRoute' })).toBeInTheDocument();
    expect(screen.getByText('Drone Flight Planning')).toBeInTheDocument();
  });
});
