import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { QueryProvider } from '@web/components/providers/query-provider';

describe('QueryProvider', () => {
  it('provides one stable browser QueryClient across rerenders', () => {
    const clients: QueryClient[] = [];

    function Consumer() {
      clients.push(useQueryClient());
      return <span>query-ready</span>;
    }

    const view = render(
      <QueryProvider>
        <Consumer />
      </QueryProvider>,
    );

    view.rerender(
      <QueryProvider>
        <Consumer />
      </QueryProvider>,
    );

    expect(screen.getByText('query-ready')).toBeInTheDocument();
    expect(clients).toHaveLength(2);
    expect(clients[0]).toBe(clients[1]);
  });
});
