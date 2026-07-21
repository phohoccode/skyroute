import { describe, expect, it } from 'vitest';

import {
  compassDirection,
  formatNumber,
  formatVisibility,
  windDirectionText,
} from '@web/features/flight-plans/components/weather-format';

describe('weather format helpers', () => {
  it('uses deterministic compass boundaries and preserves Open-Meteo wind semantics', () => {
    expect(compassDirection(null)).toBeNull();
    expect(compassDirection(0)).toBe('N');
    expect(compassDirection(22.499)).toBe('N');
    expect(compassDirection(22.5)).toBe('NE');
    expect(compassDirection(337.5)).toBe('N');
    expect(windDirectionText(360)).toBe('360 degrees N, wind from this direction');
  });

  it('does not fabricate values for unavailable fields or zero measurements', () => {
    expect(formatNumber(null, 'm/s')).toBe('Not available');
    expect(formatNumber(0, 'm/s')).toBe('0.0 m/s');
    expect(formatVisibility(null)).toBe('Not available');
    expect(formatVisibility(0)).toBe('0 m');
  });
});
