import { describe, expect, it, vi } from 'vitest';

import {
  API_CONTENT_SECURITY_POLICY,
  SecurityHeadersMiddleware,
} from '@api/common/http/security-headers.middleware';
import type { HttpResponse } from '@api/common/http/http.types';

function applyHeaders(
  input: Readonly<{ hstsEnabled: boolean; production: boolean; secure: boolean }>,
) {
  const headers = new Map<string, string>();
  const response = {
    json: vi.fn(),
    once: vi.fn(),
    setHeader: (name: string, value: string) => headers.set(name, value),
    status: vi.fn(),
    statusCode: 200,
  } as unknown as HttpResponse;
  const middleware = new SecurityHeadersMiddleware({
    hstsEnabled: input.hstsEnabled,
    nodeEnvironment: input.production ? 'production' : 'development',
    port: 3001,
    trustProxyHops: 0,
    webOrigins: [],
  });
  const next = vi.fn();
  middleware.use(
    { headers: {}, method: 'GET', secure: input.secure, url: '/health' },
    response,
    next,
  );
  return { headers, next };
}

describe('API security headers', () => {
  it('sets restrictive JSON API headers without a wildcard or legacy XSS header', () => {
    const { headers, next } = applyHeaders({
      hstsEnabled: false,
      production: false,
      secure: false,
    });

    expect(headers.get('Content-Security-Policy')).toBe(API_CONTENT_SECURITY_POLICY);
    expect(headers.get('Content-Security-Policy')).not.toContain('*');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(headers.get('Permissions-Policy')).toContain('camera=()');
    expect(headers.has('X-XSS-Protection')).toBe(false);
    expect(headers.has('Strict-Transport-Security')).toBe(false);
    expect(next).toHaveBeenCalledOnce();
  });

  it('emits HSTS only for an explicitly enabled production HTTPS request', () => {
    expect(
      applyHeaders({ hstsEnabled: true, production: true, secure: true }).headers.get(
        'Strict-Transport-Security',
      ),
    ).toBe('max-age=31536000; includeSubDomains');
    expect(
      applyHeaders({ hstsEnabled: true, production: true, secure: false }).headers.has(
        'Strict-Transport-Security',
      ),
    ).toBe(false);
  });
});
