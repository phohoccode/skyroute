import { describe, expect, it } from 'vitest';

import { createCorsOptions } from '@api/config/cors.config';

describe('CORS configuration', () => {
  it('only enables CORS for an explicitly configured origin without credentials', () => {
    expect(createCorsOptions('http://localhost:3000')).toEqual({
      origin: 'http://localhost:3000',
      credentials: false,
      exposedHeaders: ['Retry-After', 'X-Correlation-ID'],
    });
  });

  it('leaves CORS disabled when no web origin is configured', () => {
    expect(createCorsOptions(undefined)).toBeUndefined();
  });
});
