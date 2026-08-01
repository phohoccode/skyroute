import { act, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';
import type { CurrentUser } from '@web/features/auth/types';

const user: CurrentUser = {
  id: '1',
  email: 'pilot@example.com',
  displayName: 'SkyRoute Pilot',
  role: 'USER',
  status: 'ACTIVE',
  lastLoginAt: null,
  createdAt: '2026-07-19T00:00:00.000Z',
  updatedAt: '2026-07-19T00:00:00.000Z',
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-correlation-id': 'test-correlation-id' },
  });
}

function error(code: string, status = 401): Response {
  return response(
    {
      success: false,
      error: {
        code,
        message: 'Request rejected',
        details: [],
        correlationId: 'test-correlation-id',
      },
      timestamp: '2026-07-19T00:00:00.000Z',
      path: '/auth/me',
    },
    status,
  );
}

let auth: ReturnType<typeof useAuth> | undefined;

type ConsumerProps = Readonly<{
  onAuthChange(value: ReturnType<typeof useAuth>): void;
}>;

function Consumer({ onAuthChange }: ConsumerProps) {
  const value = useAuth();

  useEffect(() => {
    onAuthChange(value);
  }, [onAuthChange, value]);

  return <p>{value.state.status}</p>;
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Consumer onAuthChange={(value) => (auth = value)} />
    </AuthProvider>,
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    auth = undefined;
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('becomes unauthenticated without stored tokens', async () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetcher);

    renderProvider();

    await waitFor(() => expect(screen.getByText('unauthenticated')).toBeInTheDocument());
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('restores a stored session by calling /auth/me with the access token', async () => {
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(user));
    vi.stubGlobal('fetch', fetcher);

    renderProvider();

    await waitFor(() => expect(screen.getByText('authenticated')).toBeInTheDocument());
    const [input, init] = fetcher.mock.calls[0];
    expect(String(input)).toBe('http://api.test/auth/me');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer access-token');
  });

  it('shares one refresh request across concurrent 401 responses and retries each request once', async () => {
    authTokenStorage.write({ accessToken: 'expired-access', refreshToken: 'refresh-token' });
    let refreshCalls = 0;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const authorization = new Headers(init?.headers).get('authorization');

      if (url.endsWith('/auth/me')) {
        return response(user);
      }

      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return response({
          accessToken: 'fresh-access',
          refreshToken: 'fresh-refresh',
          expiresIn: 900,
          tokenType: 'Bearer',
          user,
        });
      }

      return authorization === 'Bearer fresh-access'
        ? response({ ok: true })
        : error('INVALID_ACCESS_TOKEN');
    });
    vi.stubGlobal('fetch', fetcher);

    renderProvider();
    await waitFor(() => expect(auth?.state.status).toBe('authenticated'));
    await act(async () => {
      await Promise.all([auth?.request('/protected-a'), auth?.request('/protected-b')]);
    });

    expect(refreshCalls).toBe(1);
    expect(authTokenStorage.read()).toEqual({
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
    });
    expect(
      fetcher.mock.calls.filter(([input]) => String(input).endsWith('/protected-a')).length,
    ).toBe(2);
    expect(
      fetcher.mock.calls.filter(([input]) => String(input).endsWith('/protected-b')).length,
    ).toBe(2);
  });

  it('clears local tokens when refresh or logout fails', async () => {
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(error('REFRESH_TOKEN_REVOKED'));
    vi.stubGlobal('fetch', fetcher);

    renderProvider();
    await waitFor(() => expect(auth?.state.status).toBe('authenticated'));

    await act(async () => {
      await expect(auth?.refreshSession()).rejects.toBeDefined();
    });
    expect(authTokenStorage.read()).toBeNull();
    await waitFor(() => expect(auth?.state.status).toBe('unauthenticated'));
    expect(auth?.state).toEqual({
      reason: 'SESSION_EXPIRED',
      status: 'unauthenticated',
      user: null,
    });
  });

  it('keeps session tokens for a retryable session-restore network failure', async () => {
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Network unavailable')),
    );

    renderProvider();

    await waitFor(() =>
      expect(auth?.state).toEqual({
        reason: 'NETWORK_UNAVAILABLE',
        status: 'unavailable',
        user: null,
      }),
    );
    expect(authTokenStorage.read()).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
  });

  it.each(['ACCOUNT_LOCKED', 'ACCOUNT_ARCHIVED'])(
    'clears protected identity when /auth/me reports %s',
    async (code) => {
      authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
      vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(error(code, 403)));

      renderProvider();

      await waitFor(() => expect(auth?.state.status).toBe('unauthenticated'));
      expect(authTokenStorage.read()).toBeNull();
      expect(auth?.state).toEqual({
        reason: 'SESSION_EXPIRED',
        status: 'unauthenticated',
        user: null,
      });
    },
  );

  it('does not restore tokens when a refresh resolves after a password-change logout', async () => {
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    let resolveRefresh: ((value: Response) => void) | undefined;
    const refreshResponse = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    const fetcher = vi.fn<typeof fetch>((input) => {
      const url = String(input);

      if (url.endsWith('/auth/me')) {
        return Promise.resolve(response(user));
      }

      if (url.endsWith('/auth/refresh')) {
        return refreshResponse;
      }

      return Promise.resolve(error('INVALID_ACCESS_TOKEN'));
    });
    vi.stubGlobal('fetch', fetcher);

    renderProvider();
    await waitFor(() => expect(auth?.state.status).toBe('authenticated'));

    const pendingRequest = auth?.request('/protected');
    await waitFor(() =>
      expect(fetcher.mock.calls.some(([input]) => String(input).endsWith('/auth/refresh'))).toBe(
        true,
      ),
    );
    act(() => auth?.clearAfterPasswordChange());
    resolveRefresh?.(
      response({
        accessToken: 'fresh-access',
        refreshToken: 'fresh-refresh',
        expiresIn: 900,
        tokenType: 'Bearer',
        user,
      }),
    );

    await expect(pendingRequest).rejects.toBeDefined();
    expect(authTokenStorage.read()).toBeNull();
    expect(auth?.state).toEqual({
      reason: 'PASSWORD_CHANGED',
      status: 'unauthenticated',
      user: null,
    });
  });

  it('does not restore profile state when an update resolves after session invalidation', async () => {
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    let resolveUpdate: ((value: Response) => void) | undefined;
    const updateResponse = new Promise<Response>((resolve) => {
      resolveUpdate = resolve;
    });
    const fetcher = vi.fn<typeof fetch>((input, init) => {
      if (String(input).endsWith('/auth/me') && init?.method === 'PATCH') {
        return updateResponse;
      }

      return Promise.resolve(response(user));
    });
    vi.stubGlobal('fetch', fetcher);

    renderProvider();
    await waitFor(() => expect(auth?.state.status).toBe('authenticated'));
    const pendingUpdate = auth?.updateProfile({ displayName: 'Stale profile' });
    act(() => auth?.clearAfterPasswordChange());
    resolveUpdate?.(response({ ...user, displayName: 'Stale profile' }));

    await expect(pendingUpdate).rejects.toMatchObject({
      options: { code: 'AUTHENTICATION_REQUIRED' },
    });
    expect(authTokenStorage.read()).toBeNull();
    expect(auth?.state).toEqual({
      reason: 'PASSWORD_CHANGED',
      status: 'unauthenticated',
      user: null,
    });
  });
});
