import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  clearAdminQueryCache,
  clearProtectedQueryCache,
  QueryProvider,
} from '@web/components/providers/query-provider';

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

  it('removes cached Admin data without clearing unrelated user queries', () => {
    let client: QueryClient | undefined;
    function Consumer() {
      client = useQueryClient();
      return null;
    }
    render(
      <QueryProvider>
        <Consumer />
      </QueryProvider>,
    );
    client?.setQueryData(['admin', 'audit'], { items: ['private'] });
    client?.setQueryData(['flight-plans'], { items: ['owned'] });

    act(() => clearAdminQueryCache());

    expect(client?.getQueryData(['admin', 'audit'])).toBeUndefined();
    expect(client?.getQueryData(['flight-plans'])).toEqual({ items: ['owned'] });
  });

  it('clears protected workspace and Admin data while retaining explicitly public queries', () => {
    let client: QueryClient | undefined;
    function Consumer() {
      client = useQueryClient();
      return null;
    }
    render(
      <QueryProvider>
        <Consumer />
      </QueryProvider>,
    );
    client?.setQueryData(['dashboard'], { owner: 'previous-user' });
    client?.setQueryData(['admin', 'audit'], { items: ['private'] });
    client?.setQueryData(['flight-plan-templates', 'list', 'saved'], {
      savedByCurrentUser: true,
    });
    client?.setQueryData(['drones'], [{ id: 'previous-user-drone' }]);
    client?.setQueryData(['batteries'], [{ id: 'previous-user-battery' }]);
    client?.setQueryData(['public', 'metadata'], { name: 'SkyRoute' });

    act(() => clearProtectedQueryCache());

    expect(client?.getQueryData(['dashboard'])).toBeUndefined();
    expect(client?.getQueryData(['admin', 'audit'])).toBeUndefined();
    expect(client?.getQueryData(['flight-plan-templates', 'list', 'saved'])).toBeUndefined();
    expect(client?.getQueryData(['drones'])).toBeUndefined();
    expect(client?.getQueryData(['batteries'])).toBeUndefined();
    expect(client?.getQueryData(['public', 'metadata'])).toEqual({ name: 'SkyRoute' });
  });
});
