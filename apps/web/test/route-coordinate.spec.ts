import { describe, expect, it } from 'vitest';

import {
  isValidRouteCoordinate,
  parseRouteCoordinate,
} from '@web/features/flight-plans/validation/route-coordinate';

describe('route coordinate validation', () => {
  it('accepts finite boundary coordinates including zero', () => {
    expect(isValidRouteCoordinate({ latitude: 0, longitude: 0 })).toBe(true);
    expect(isValidRouteCoordinate({ latitude: -90, longitude: 180 })).toBe(true);
    expect(parseRouteCoordinate(' 0 ', 'latitude')).toEqual({ valid: true, value: 0 });
  });

  it('rejects empty, non-finite, and out-of-range values', () => {
    expect(parseRouteCoordinate('', 'latitude')).toEqual({
      message: 'Nhập vĩ độ.',
      valid: false,
    });
    expect(parseRouteCoordinate('Infinity', 'longitude').valid).toBe(false);
    expect(parseRouteCoordinate('90.001', 'latitude').valid).toBe(false);
    expect(parseRouteCoordinate('-180.001', 'longitude').valid).toBe(false);
    expect(isValidRouteCoordinate({ latitude: Number.NaN, longitude: 106 })).toBe(false);
  });
});
