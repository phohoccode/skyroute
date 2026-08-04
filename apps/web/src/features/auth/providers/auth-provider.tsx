'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { clearProtectedQueryCache } from '@web/components/providers/query-provider';

import { ApiClientError, requestJson, requestStream } from '../api/api-client';
import type { RequestWithSession } from '../api/api-client';
import { updateProfile as updateProfileRequest } from '../api/auth-api';
import { authTokenStorage } from '../storage/auth-token-storage';
import type {
  AuthenticationResponse,
  AuthState,
  AuthTokens,
  CurrentUser,
  LoginInput,
  UpdateProfileInput,
} from '../types';

type AuthContextValue = Readonly<{
  clearAfterPasswordChange(): void;
  login(input: LoginInput): Promise<CurrentUser>;
  logout(): Promise<void>;
  refreshSession(): Promise<void>;
  request: RequestWithSession;
  stream(path: string, init?: RequestInit): Promise<Response>;
  state: AuthState;
  updateProfile(input: UpdateProfileInput): Promise<CurrentUser>;
}>;

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const unauthenticatedState: AuthState = { status: 'unauthenticated', user: null };

function isSessionInvalidationError(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    (error.options.status === 401 ||
      error.options.code === 'INVALID_ACCESS_TOKEN' ||
      error.options.code === 'REFRESH_TOKEN_EXPIRED' ||
      error.options.code === 'REFRESH_TOKEN_REVOKED' ||
      error.options.code === 'INVALID_REFRESH_TOKEN' ||
      error.options.code === 'ACCOUNT_LOCKED' ||
      error.options.code === 'ACCOUNT_ARCHIVED')
  );
}

function getUnavailableReason(error: unknown): 'API_UNAVAILABLE' | 'NETWORK_UNAVAILABLE' {
  return error instanceof ApiClientError &&
    (error.options.status >= 500 || error.options.status === 429)
    ? 'API_UNAVAILABLE'
    : 'NETWORK_UNAVAILABLE';
}

type AuthProviderProps = Readonly<{
  children: ReactNode;
}>;

export function AuthProvider({ children }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null });
  const tokensRef = useRef<AuthTokens | null>(null);
  const refreshPromiseRef = useRef<Promise<AuthTokens> | null>(null);
  const sessionVersionRef = useRef(0);

  const clearSession = useCallback((reason?: 'SESSION_EXPIRED'): void => {
    sessionVersionRef.current += 1;
    tokensRef.current = null;
    authTokenStorage.clear();
    clearProtectedQueryCache();
    setState(
      reason === undefined
        ? unauthenticatedState
        : { reason, status: 'unauthenticated', user: null },
    );
  }, []);

  const clearAfterPasswordChange = useCallback((): void => {
    sessionVersionRef.current += 1;
    tokensRef.current = null;
    authTokenStorage.clear();
    clearProtectedQueryCache();
    setState({ reason: 'PASSWORD_CHANGED', status: 'unauthenticated', user: null });
  }, []);

  const setTokens = useCallback((tokens: AuthTokens): void => {
    tokensRef.current = tokens;
    authTokenStorage.write(tokens);
  }, []);

  const loadCurrentUser = useCallback(async (accessToken: string): Promise<CurrentUser> => {
    return requestJson<CurrentUser>('/auth/me', { accessToken });
  }, []);

  const refreshTokens = useCallback(async (): Promise<AuthTokens> => {
    if (refreshPromiseRef.current !== null) {
      return refreshPromiseRef.current;
    }

    const activeTokens = tokensRef.current;
    const sessionVersion = sessionVersionRef.current;

    if (activeTokens === null) {
      throw new ApiClientError('Authentication is required', {
        code: 'AUTHENTICATION_REQUIRED',
        correlationId: null,
        status: 401,
      });
    }

    const refreshPromise = requestJson<AuthenticationResponse>('/auth/refresh', {
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: activeTokens.refreshToken }),
      },
    })
      .then((response) => {
        if (sessionVersionRef.current !== sessionVersion) {
          throw new ApiClientError('Authentication session changed', {
            code: 'AUTHENTICATION_REQUIRED',
            correlationId: null,
            status: 401,
          });
        }

        const tokens = {
          accessToken: response.accessToken,
          refreshToken: response.refreshToken,
        };
        setTokens(tokens);
        return tokens;
      })
      .catch((error: unknown) => {
        if (sessionVersionRef.current === sessionVersion && isSessionInvalidationError(error)) {
          clearSession('SESSION_EXPIRED');
        }
        throw error;
      });

    refreshPromiseRef.current = refreshPromise;
    void refreshPromise.then(
      () => {
        if (refreshPromiseRef.current === refreshPromise) {
          refreshPromiseRef.current = null;
        }
      },
      () => {
        if (refreshPromiseRef.current === refreshPromise) {
          refreshPromiseRef.current = null;
        }
      },
    );

    return refreshPromise;
  }, [clearSession, setTokens]);

  const request = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const execute = async (retried: boolean): Promise<T> => {
        const activeTokens = tokensRef.current;

        if (activeTokens === null) {
          throw new ApiClientError('Authentication is required', {
            code: 'AUTHENTICATION_REQUIRED',
            correlationId: null,
            status: 401,
          });
        }

        try {
          return await requestJson<T>(path, { accessToken: activeTokens.accessToken, init });
        } catch (error) {
          if (!(error instanceof ApiClientError) || error.options.status !== 401 || retried) {
            throw error;
          }

          await refreshTokens();
          return execute(true);
        }
      };

      return execute(false);
    },
    [refreshTokens],
  );

  const refreshSession = useCallback(async (): Promise<void> => {
    const tokens = await refreshTokens();

    try {
      const user = await loadCurrentUser(tokens.accessToken);
      setState({ status: 'authenticated', user });
    } catch (error) {
      if (isSessionInvalidationError(error)) {
        clearSession('SESSION_EXPIRED');
      } else {
        setState({ reason: getUnavailableReason(error), status: 'unavailable', user: null });
      }
      throw error;
    }
  }, [clearSession, loadCurrentUser, refreshTokens]);

  const stream = useCallback(
    async (path: string, init?: RequestInit): Promise<Response> => {
      const execute = async (retried: boolean): Promise<Response> => {
        const activeTokens = tokensRef.current;
        if (activeTokens === null) {
          throw new ApiClientError('Authentication is required', {
            code: 'AUTHENTICATION_REQUIRED',
            correlationId: null,
            status: 401,
          });
        }
        try {
          return await requestStream(path, { accessToken: activeTokens.accessToken, init });
        } catch (error) {
          if (!(error instanceof ApiClientError) || error.options.status !== 401 || retried) {
            throw error;
          }
          await refreshTokens();
          return execute(true);
        }
      };
      return execute(false);
    },
    [refreshTokens],
  );

  const login = useCallback(
    async (input: LoginInput): Promise<CurrentUser> => {
      const response = await requestJson<AuthenticationResponse>('/auth/login', {
        init: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
      });
      const tokens = { accessToken: response.accessToken, refreshToken: response.refreshToken };
      setTokens(tokens);

      try {
        const user = await loadCurrentUser(tokens.accessToken);
        setState({ status: 'authenticated', user });
        return user;
      } catch (error) {
        if (isSessionInvalidationError(error)) {
          clearSession('SESSION_EXPIRED');
        } else {
          setState({ reason: getUnavailableReason(error), status: 'unavailable', user: null });
        }
        throw error;
      }
    },
    [clearSession, loadCurrentUser, setTokens],
  );

  const logout = useCallback(async (): Promise<void> => {
    const accessToken = tokensRef.current?.accessToken;
    clearSession();

    if (accessToken === undefined) {
      return;
    }

    try {
      await requestJson('/auth/logout', { accessToken, init: { method: 'POST' } });
    } catch {
      // Local credentials are already removed even if the server token is expired or unavailable.
    }
  }, [clearSession]);

  const updateProfile = useCallback(
    async (input: UpdateProfileInput): Promise<CurrentUser> => {
      const sessionVersion = sessionVersionRef.current;
      const user = await updateProfileRequest(request, input);

      if (sessionVersionRef.current !== sessionVersion || tokensRef.current === null) {
        throw new ApiClientError('Authentication session changed', {
          code: 'AUTHENTICATION_REQUIRED',
          correlationId: null,
          status: 401,
        });
      }

      setState((current) =>
        current.status === 'authenticated' && current.user.id === user.id
          ? { status: 'authenticated', user }
          : current,
      );
      return user;
    },
    [request],
  );

  useEffect(() => {
    const restoreSession = async (): Promise<void> => {
      const tokens = authTokenStorage.read();

      if (tokens === null) {
        setState(unauthenticatedState);
        return;
      }

      tokensRef.current = tokens;
      const sessionVersion = sessionVersionRef.current;

      try {
        const user = await request<CurrentUser>('/auth/me');
        setState({ status: 'authenticated', user });
      } catch (error) {
        if (sessionVersion !== sessionVersionRef.current) {
          return;
        }

        if (isSessionInvalidationError(error)) {
          clearSession('SESSION_EXPIRED');
        } else {
          setState({ reason: getUnavailableReason(error), status: 'unavailable', user: null });
        }
      }
    };

    void restoreSession();
  }, [clearSession, request]);

  const value = useMemo<AuthContextValue>(
    () => ({
      clearAfterPasswordChange,
      login,
      logout,
      refreshSession,
      request,
      state,
      stream,
      updateProfile,
    }),
    [
      clearAfterPasswordChange,
      login,
      logout,
      refreshSession,
      request,
      state,
      stream,
      updateProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);

  if (value === undefined) {
    throw new Error('useAuth must be used within AuthProvider');
  }

  return value;
}
