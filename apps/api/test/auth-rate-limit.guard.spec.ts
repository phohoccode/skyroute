import 'reflect-metadata';

import type { ExecutionContext } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { AuthRateLimit } from '@api/modules/auth/rate-limit/auth-rate-limit.decorator';
import {
  AuthRateLimitGuard,
  getAuthRateLimitSubjects,
  getConnectionAddress,
} from '@api/modules/auth/rate-limit/auth-rate-limit.guard';
import type { AuthRateLimitStore } from '@api/modules/auth/rate-limit/auth-rate-limit.store';
import { authRateLimitConfig, type AuthRateLimitAction } from '@api/config/auth-rate-limit.config';
import type { HttpResponse } from '@api/common/http/http.types';

const config = {
  keyPrefix: 'test:auth-rate-limit',
  policies: {
    REGISTER: { limit: 2, ttlMs: 60_000 },
    LOGIN: { limit: 3, ttlMs: 60_000 },
    REFRESH: { limit: 4, ttlMs: 60_000 },
    CHANGE_PASSWORD: { limit: 2, ttlMs: 60_000 },
  },
} as ConfigType<typeof authRateLimitConfig>;

function createContext(action: AuthRateLimitAction): Readonly<{
  context: ExecutionContext;
  headers: Map<string, string>;
}> {
  class Fixture {
    @AuthRateLimit(action)
    public handler(this: void): void {}
  }

  const headers = new Map<string, string>();
  const response: HttpResponse = {
    json: () => undefined,
    once: () => undefined,
    setHeader: (name, value) => headers.set(name, value),
    status: () => response,
    statusCode: 200,
  };
  const request = {
    headers: { 'x-forwarded-for': '203.0.113.42' },
    method: 'POST',
    socket: { remoteAddress: '127.0.0.1' },
    url: '/auth/test',
  };
  const context = {
    getClass: () => Fixture,
    getHandler: () => Fixture.prototype.handler,
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: <T>() => request as T,
      getResponse: <T>() => response as T,
    }),
  } as unknown as ExecutionContext;

  return { context, headers };
}

describe('AuthRateLimitGuard', () => {
  it('uses the direct socket address instead of client-controlled forwarding headers', () => {
    expect(
      getConnectionAddress({
        headers: { 'x-forwarded-for': '203.0.113.42' },
        method: 'POST',
        socket: { remoteAddress: '127.0.0.1' },
        url: '/auth/login',
      }),
    ).toBe('127.0.0.1');
  });

  it('normalizes account subjects without exposing the raw email in Redis keys', () => {
    expect(
      getAuthRateLimitSubjects('LOGIN', {
        body: { email: ' Pilot@Example.Test ' },
        headers: {},
        method: 'POST',
        socket: { remoteAddress: '127.0.0.1' },
        url: '/auth/login',
      }),
    ).toEqual([
      { kind: 'ip', value: '127.0.0.1' },
      { kind: 'email', value: 'pilot@example.test' },
    ]);
  });

  it('allows a request within its configured limit', async () => {
    const consume = vi.fn().mockResolvedValue({ count: 3, retryAfterMs: 60_000 });
    const guard = new AuthRateLimitGuard(new Reflector(), config, {
      consume,
    } as unknown as AuthRateLimitStore);
    const { context } = createContext('LOGIN');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(consume).toHaveBeenCalledTimes(2);
    expect(consume).toHaveBeenCalledWith(
      expect.stringMatching(/:LOGIN:(?:ip|email):[a-f0-9]{64}$/),
      60_000,
    );
  });

  it.each<AuthRateLimitAction>(['REGISTER', 'LOGIN', 'REFRESH', 'CHANGE_PASSWORD'])(
    'rejects %s requests above the configured endpoint limit with retry guidance',
    async (action) => {
      const consume = vi.fn().mockResolvedValue({
        count: config.policies[action].limit + 1,
        retryAfterMs: 4_001,
      });
      const guard = new AuthRateLimitGuard(new Reflector(), config, {
        consume,
      } as unknown as AuthRateLimitStore);
      const { context, headers } = createContext(action);

      await expect(guard.canActivate(context)).rejects.toMatchObject({
        status: 429,
      });
      expect(headers.get('Retry-After')).toBe('5');
      await expect(guard.canActivate(context)).rejects.toMatchObject({
        response: {
          code: 'AUTH_RATE_LIMITED',
          retryAfterSeconds: 5,
        },
      });
    },
  );

  it('fails closed when the distributed Redis limiter is unavailable', async () => {
    const guard = new AuthRateLimitGuard(new Reflector(), config, {
      consume: vi.fn().mockRejectedValue(new Error('redis unavailable')),
    } as unknown as AuthRateLimitStore);

    await expect(guard.canActivate(createContext('LOGIN').context)).rejects.toMatchObject({
      status: 503,
    });
  });
});
