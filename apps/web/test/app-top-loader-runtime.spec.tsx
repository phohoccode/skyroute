import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { AppTopLoader } from '@web/components/navigation/app-top-loader';

describe('AppTopLoader runtime integration', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('renders and completes NProgress without a missing bar or duplicate root', async () => {
    render(
      <StrictMode>
        <AppTopLoader />
        <a href="/runtime-target" onClick={(event) => event.preventDefault()}>
          Runtime target
        </a>
      </StrictMode>,
    );

    expect(document.querySelectorAll('#nprogress')).toHaveLength(0);
    expect(() =>
      fireEvent.click(screen.getByRole('link', { name: 'Runtime target' })),
    ).not.toThrow();

    const progressRoots = document.querySelectorAll('#nprogress');
    expect(progressRoots).toHaveLength(1);
    expect(progressRoots[0]?.querySelector('[role="bar"]')).not.toBeNull();

    window.history.pushState({}, '', '/runtime-target');

    await waitFor(() => expect(document.querySelectorAll('#nprogress')).toHaveLength(0), {
      timeout: 1_500,
    });
  });
});
