import 'reflect-metadata';

import type { ExecutionContext } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';
import type { SecurityRateLimitStore } from '@api/common/rate-limit/security-rate-limit.store';
import {
  SECURITY_RATE_LIMIT_POLICY_VERSION,
  securityRateLimitConfig,
  type SecurityRateLimitAction,
} from '@api/config/security-rate-limit.config';
import type { HttpResponse } from '@api/common/http/http.types';

const config = {
  keyPrefix: 'test:security-rate-limit',
  policyVersion: SECURITY_RATE_LIMIT_POLICY_VERSION,
  policies: {
    ANALYSIS_CREATE: { errorCode: 'ANALYSIS_RATE_LIMITED', limit: 2, ttlMs: 60_000 },
    ANALYSIS_RETRY: { errorCode: 'ANALYSIS_RATE_LIMITED', limit: 1, ttlMs: 3_600_000 },
    ANALYSIS_AUXILIARY: { errorCode: 'ANALYSIS_RATE_LIMITED', limit: 3, ttlMs: 60_000 },
    FLIGHT_LOG_UPLOAD: { errorCode: 'UPLOAD_RATE_LIMITED', limit: 1, ttlMs: 3_600_000 },
    GEOCODING_SEARCH: { errorCode: 'GEOCODING_RATE_LIMITED', limit: 3, ttlMs: 60_000 },
    RESTRICTED_ZONE_IMPORT: { errorCode: 'UPLOAD_RATE_LIMITED', limit: 1, ttlMs: 3_600_000 },
    TEMPLATE_REPORT: {
      errorCode: 'FLIGHT_PLAN_TEMPLATE_REPORT_RATE_LIMITED',
      limit: 10,
      ttlMs: 3_600_000,
    },
  },
} as ConfigType<typeof securityRateLimitConfig>;

function contextFor(
  action: SecurityRateLimitAction,
  userId = 'user-1',
): Readonly<{
  context: ExecutionContext;
  headers: Map<string, string>;
}> {
  class Fixture {
    @SecurityRateLimit(action)
    public handler(this: void): void {}
  }
  const headers = new Map<string, string>();
  const response: HttpResponse = {
    json: vi.fn(),
    once: vi.fn(),
    setHeader: (name, value) => headers.set(name, value),
    status: () => response,
    statusCode: 200,
  };
  const request = {
    headers: {},
    method: 'POST',
    params: { id: 'resource-7' },
    principal: { role: 'USER', sessionId: 'session-1', userId },
    url: '/sensitive/resource-7',
  };
  return {
    context: {
      getClass: () => Fixture,
      getHandler: () => Fixture.prototype.handler,
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: <T>() => request as T,
        getResponse: <T>() => response as T,
      }),
    } as unknown as ExecutionContext,
    headers,
  };
}

describe('sensitive operation rate limiting', () => {
  it('uses user and owned-resource keys so a different IP or session cannot bypass it', async () => {
    const consume = vi
      .fn<SecurityRateLimitStore['consume']>()
      .mockResolvedValue({ count: 1, retryAfterMs: 60_000 });
    const guard = new SecurityRateLimitGuard(new Reflector(), config, {
      consume,
    } as unknown as SecurityRateLimitStore);

    await expect(guard.canActivate(contextFor('ANALYSIS_CREATE').context)).resolves.toBe(true);
    expect(consume).toHaveBeenCalledTimes(2);
    expect(consume.mock.calls.map(([key]) => key)).toEqual([
      expect.stringMatching(/:ANALYSIS_CREATE:user:[a-f0-9]{64}$/),
      expect.stringMatching(/:ANALYSIS_CREATE:resource:[a-f0-9]{64}$/),
    ]);
  });

  it.each([
    ['ANALYSIS_CREATE', 'ANALYSIS_RATE_LIMITED'],
    ['ANALYSIS_RETRY', 'ANALYSIS_RATE_LIMITED'],
    ['FLIGHT_LOG_UPLOAD', 'UPLOAD_RATE_LIMITED'],
    ['GEOCODING_SEARCH', 'GEOCODING_RATE_LIMITED'],
    ['RESTRICTED_ZONE_IMPORT', 'UPLOAD_RATE_LIMITED'],
    ['TEMPLATE_REPORT', 'FLIGHT_PLAN_TEMPLATE_REPORT_RATE_LIMITED'],
  ] as const)('returns a safe 429 envelope contract for %s', async (action, code) => {
    const guard = new SecurityRateLimitGuard(new Reflector(), config, {
      consume: vi.fn().mockResolvedValue({
        count: config.policies[action].limit + 1,
        retryAfterMs: 2_001,
      }),
    } as unknown as SecurityRateLimitStore);
    const fixture = contextFor(action);

    await expect(guard.canActivate(fixture.context)).rejects.toMatchObject({
      response: { code, retryAfterSeconds: 3 },
      status: 429,
    });
    expect(fixture.headers.get('Retry-After')).toBe('3');
  });

  it('fails closed instead of silently becoming unlimited when Redis is unavailable', async () => {
    const guard = new SecurityRateLimitGuard(new Reflector(), config, {
      consume: vi.fn().mockRejectedValue(new Error('redis unavailable')),
    } as unknown as SecurityRateLimitStore);

    await expect(guard.canActivate(contextFor('FLIGHT_LOG_UPLOAD').context)).rejects.toMatchObject({
      status: 503,
    });
  });
});
