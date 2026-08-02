import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  getValidPositionCoordinates,
  mapGeolocationError,
  readGeolocationPermissionState,
  USER_LOCATION_MESSAGES,
} from '@web/features/flight-plans/components/user-geolocation';

describe('user geolocation helpers', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'permissions');
    vi.restoreAllMocks();
  });

  it.each([
    [1, 'permission-denied'],
    [2, 'position-unavailable'],
    [3, 'timeout'],
    [99, 'unknown'],
  ] as const)('maps browser error code %s to %s', (browserCode, expectedCode) => {
    const result = mapGeolocationError({ code: browserCode });

    expect(result).toEqual({
      code: expectedCode,
      message: USER_LOCATION_MESSAGES[expectedCode],
    });
  });

  it.each(['granted', 'prompt', 'denied'] as const)(
    'reports the supporting Permissions API state %s without interpreting it',
    async (state) => {
      const query = vi.fn().mockResolvedValue({ state });
      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: { query },
      });

      await expect(readGeolocationPermissionState()).resolves.toBe(state);
      expect(query).toHaveBeenCalledWith({ name: 'geolocation' });
    },
  );

  it('does not fail when Permissions API is missing or rejects the query', async () => {
    Reflect.deleteProperty(navigator, 'permissions');
    await expect(readGeolocationPermissionState()).resolves.toBe('unsupported');

    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockRejectedValue(new Error('unsupported descriptor')) },
    });
    await expect(readGeolocationPermissionState()).resolves.toBe('unavailable');
  });

  it('accepts finite in-range coordinates and rejects invalid coordinates or accuracy', () => {
    expect(
      getValidPositionCoordinates({ coords: { accuracy: 5, latitude: 10.7, longitude: 106.6 } }),
    ).toEqual([106.6, 10.7]);
    expect(
      getValidPositionCoordinates({
        coords: { accuracy: Number.NaN, latitude: 10.7, longitude: 106.6 },
      }),
    ).toBeNull();
    expect(
      getValidPositionCoordinates({ coords: { accuracy: 5, latitude: 91, longitude: 106.6 } }),
    ).toBeNull();
    expect(
      getValidPositionCoordinates({ coords: { accuracy: 5, latitude: 10.7, longitude: Infinity } }),
    ).toBeNull();
  });
});
