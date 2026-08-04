import { describe, expect, it } from 'vitest';

import { flightPlanFormSchema } from '@web/features/flight-plans/validation/flight-plan-schemas';

const validForm = {
  batteryId: '2',
  name: 'Reserve contract',
  reservePercent: 20,
  scheduledAt: '2030-01-01T10:00',
  userDroneId: '1',
  waypoints: [
    {
      altitudeMeters: 30,
      clientId: 'home',
      hoverSeconds: 0,
      latitude: 16,
      longitude: 108,
      speedMps: 5,
      type: 'HOME' as const,
    },
    {
      altitudeMeters: 30,
      clientId: 'waypoint-1',
      hoverSeconds: 0,
      latitude: 16.001,
      longitude: 108.001,
      speedMps: 5,
      type: 'WAYPOINT' as const,
    },
  ],
};

describe('flight plan reserve schema', () => {
  it.each([0, 1, 10, 19, 20, 21, 30, 50, 80, 99, 100, 20.5, 20.25])(
    'accepts %s as a percentage value',
    (reservePercent) => {
      expect(flightPlanFormSchema.safeParse({ ...validForm, reservePercent }).success).toBe(true);
    },
  );

  it.each([-1, 100.01, 20.123, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid reserve %s before save',
    (reservePercent) => {
      expect(flightPlanFormSchema.safeParse({ ...validForm, reservePercent }).success).toBe(false);
    },
  );

  it('rejects missing and string reserve values instead of replacing them with the default', () => {
    expect(
      flightPlanFormSchema.safeParse({ ...validForm, reservePercent: undefined }).success,
    ).toBe(false);
    expect(flightPlanFormSchema.safeParse({ ...validForm, reservePercent: '20' }).success).toBe(
      false,
    );
  });
});
