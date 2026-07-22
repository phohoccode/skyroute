import { describe, expect, it } from 'vitest';

import { createCorsOptions, isCorsOriginAllowed } from '@api/config/cors.config';

describe('CORS configuration', () => {
  it('only enables CORS for an explicitly configured origin without credentials', () => {
    const options = createCorsOptions(['http://localhost:3000']);

    expect(options).toMatchObject({
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Correlation-ID'],
      credentials: false,
      exposedHeaders: ['Retry-After', 'X-Correlation-ID'],
      maxAge: 600,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      optionsSuccessStatus: 204,
    });
  });

  it('leaves CORS disabled when no web origin is configured', () => {
    expect(createCorsOptions([])).toBeUndefined();
  });

  it('allows missing server-to-server origins and exact configured browser origins only', () => {
    const origins = new Set(['https://trusted.example']);

    expect(isCorsOriginAllowed(undefined, origins)).toBe(true);
    expect(isCorsOriginAllowed('https://trusted.example', origins)).toBe(true);
    expect(isCorsOriginAllowed('null', origins)).toBe(false);
    expect(isCorsOriginAllowed('https://trusted.example.evil.com', origins)).toBe(false);
    expect(isCorsOriginAllowed('https://TRUSTED.example', origins)).toBe(false);
  });
});
