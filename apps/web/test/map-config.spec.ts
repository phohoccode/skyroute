import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MAP_STYLE_URL,
  DEFAULT_VIETNAM_MAP_CENTER,
  DEFAULT_VIETNAM_MAP_ZOOM,
  resolveMapStyleUrl,
} from '@web/lib/map/map-config';

describe('map configuration', () => {
  it('uses the configured style after trimming it', () => {
    expect(resolveMapStyleUrl(' https://maps.example.test/style.json ')).toBe(
      'https://maps.example.test/style.json',
    );
  });

  it.each([undefined, '', '   '])('uses the detailed public fallback for %s', (value) => {
    expect(resolveMapStyleUrl(value)).toBe(DEFAULT_MAP_STYLE_URL);
  });

  it('keeps the empty-route camera inside Vietnam at a regional zoom', () => {
    const [longitude, latitude] = DEFAULT_VIETNAM_MAP_CENTER;
    expect(longitude).toBeGreaterThanOrEqual(102);
    expect(longitude).toBeLessThanOrEqual(110);
    expect(latitude).toBeGreaterThanOrEqual(8);
    expect(latitude).toBeLessThanOrEqual(24);
    expect(DEFAULT_VIETNAM_MAP_ZOOM).toBeGreaterThanOrEqual(5);
    expect(DEFAULT_VIETNAM_MAP_ZOOM).toBeLessThan(7);
  });
});
