import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError, getApiBaseUrl, requestJson } from '@web/features/auth/api/api-client';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-correlation-id': 'response-correlation-id' },
  });
}

describe('API client', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test/';
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
  });

  it('reads the base URL from the public environment and attaches the bearer token', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ value: 'ok' }));

    await expect(
      requestJson<{ value: string }>('/auth/me', {
        accessToken: 'access-token',
        fetcher,
        init: { headers: new Headers({ 'content-type': 'application/json' }) },
      }),
    ).resolves.toEqual({ value: 'ok' });
    expect(getApiBaseUrl()).toBe('http://api.test');
    const [, init] = fetcher.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get('authorization')).toBe('Bearer access-token');
    expect(headers.get('content-type')).toBe('application/json');
  });

  it('parses the standardized API error envelope with its correlation ID', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      response(
        {
          success: false,
          error: {
            code: 'INVALID_ACCESS_TOKEN',
            message: 'Access token is invalid',
            details: ['Mẫu số 2 bị xung đột.'],
            fieldErrors: [{ code: 'MISSING_FINDING_CODE', path: 'rules.1.condition.findingCodes' }],
            correlationId: 'envelope-correlation-id',
          },
          timestamp: '2026-07-19T00:00:00.000Z',
          path: '/auth/me',
        },
        401,
      ),
    );

    await expect(requestJson('/auth/me', { fetcher })).rejects.toMatchObject({
      name: 'ApiClientError',
      options: {
        code: 'INVALID_ACCESS_TOKEN',
        correlationId: 'envelope-correlation-id',
        details: ['Mẫu số 2 bị xung đột.'],
        fieldErrors: [{ code: 'MISSING_FINDING_CODE', path: 'rules.1.condition.findingCodes' }],
        status: 401,
      },
    } satisfies Partial<ApiClientError>);
  });

  it('reads retry guidance from a rate-limited response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many requests',
            details: [],
            correlationId: 'envelope-correlation-id',
          },
          timestamp: '2026-07-19T00:00:00.000Z',
          path: '/auth/login',
        }),
        {
          status: 429,
          headers: {
            'content-type': 'application/json',
            'retry-after': '45',
            'x-correlation-id': 'response-correlation-id',
          },
        },
      ),
    );

    await expect(requestJson('/auth/login', { fetcher })).rejects.toMatchObject({
      name: 'ApiClientError',
      options: {
        code: 'TOO_MANY_REQUESTS',
        correlationId: 'envelope-correlation-id',
        retryAfterSeconds: 45,
        status: 429,
      },
    } satisfies Partial<ApiClientError>);
  });

  it('does not create an implicit localhost fallback when the API URL is absent', () => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;

    expect(() => getApiBaseUrl()).toThrow(ApiClientError);
  });
});
