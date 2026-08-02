import { describe, expect, it } from 'vitest';

import { createWebSecurityHeaders } from '../next.config';
import { DEFAULT_MAP_STYLE_URL } from '../src/lib/map/map-config';

function asRecord(headers: ReturnType<typeof createWebSecurityHeaders>): Record<string, string> {
  return Object.fromEntries(headers.map(({ key, value }) => [key, value]));
}

describe('web security headers', () => {
  it('builds a Next and MapLibre-compatible policy without wildcard or unsafe eval', () => {
    const headers = asRecord(
      createWebSecurityHeaders({
        apiBaseUrl: 'https://api.skyroute.example/v1',
        hstsEnabled: false,
        mapStyleUrl: 'https://maps.skyroute.example/style.json',
        production: true,
      }),
    );
    const policy = headers['Content-Security-Policy'];

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("worker-src 'self' blob:");
    expect(policy).toContain('https://api.skyroute.example');
    expect(policy).toContain('https://maps.skyroute.example');
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toMatch(/(?:^|\s)\*(?:\s|;|$)/);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=(self)');
    expect(headers['Permissions-Policy']).not.toContain('geolocation=*');
    expect(headers['Strict-Transport-Security']).toBeUndefined();
  });

  it('adds HSTS only when production HTTPS posture is explicitly enabled', () => {
    const headers = asRecord(createWebSecurityHeaders({ hstsEnabled: true, production: true }));
    expect(headers['Strict-Transport-Security']).toBe('max-age=31536000; includeSubDomains');
  });

  it('allows the fallback basemap origin when no style override is provided', () => {
    const headers = asRecord(
      createWebSecurityHeaders({
        hstsEnabled: false,
        production: true,
      }),
    );
    const policy = headers['Content-Security-Policy'];
    expect(policy).toContain(new URL(DEFAULT_MAP_STYLE_URL).origin);
  });
});
