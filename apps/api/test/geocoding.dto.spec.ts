import { describe, expect, it } from 'vitest';

import { geocodingSearchQuerySchema } from '@api/modules/geocoding/geocoding.dto';

describe('geocoding search query', () => {
  it('normalizes a bounded query and optional proximity', () => {
    expect(
      geocodingSearchQuerySchema.parse({
        country: ' VN ',
        lat: '10.7769',
        limit: '6',
        lng: '106.7009',
        q: '  Ben   Thanh market  ',
      }),
    ).toEqual({
      country: 'vn',
      lat: 10.7769,
      limit: 6,
      lng: 106.7009,
      q: 'Ben Thanh market',
    });
  });

  it.each([
    [{ q: 'ab' }, 'q'],
    [{ q: 'a'.repeat(121) }, 'q'],
    [{ q: 'valid', limit: 9 }, 'limit'],
    [{ q: 'valid', lat: 91, lng: 106 }, 'lat'],
    [{ q: 'valid', lat: 10 }, 'lng'],
    [{ q: 'valid', country: 'vietnam' }, 'country'],
    [{ q: 'Hà Nội\u0000' }, 'q'],
  ] as const)('rejects invalid or incomplete input %j', (input, path) => {
    const result = geocodingSearchQuerySchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some((issue) => issue.path.includes(path))).toBe(true);
  });
});
