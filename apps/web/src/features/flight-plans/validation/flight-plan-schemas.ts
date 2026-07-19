import { z } from 'zod';

const numericId = z.string().regex(/^[1-9]\d*$/, 'Choose an active option.');
const finiteNumber = (message: string) => z.number({ error: message }).finite(message);
const hasAtMostDecimalPlaces =
  (places: number) =>
  (value: number): boolean => {
    const factor = 10 ** places;
    return Math.abs(value * factor - Math.round(value * factor)) < Number.EPSILON * factor;
  };

const localDateTime = z
  .string()
  .trim()
  .min(1, 'Choose a scheduled date and time.')
  .refine(
    (value) => !Number.isNaN(new Date(value).getTime()),
    'Choose a valid local date and time.',
  );

export const flightPlanFormSchema = z.object({
  batteryId: numericId,
  name: z.string().trim().min(1, 'Enter a flight plan name.').max(160),
  reservePercent: finiteNumber('Enter a reserve percentage.').min(0).max(100),
  scheduledAt: localDateTime,
  userDroneId: numericId,
  waypoints: z
    .array(
      z.object({
        altitudeMeters: finiteNumber('Enter an altitude.')
          .min(0)
          .max(10_000)
          .refine(hasAtMostDecimalPlaces(3), {
            message: 'Use no more than three decimal places.',
          }),
        clientId: z.string().min(1),
        hoverSeconds: finiteNumber('Enter hover seconds.')
          .min(0)
          .max(86_400)
          .refine(hasAtMostDecimalPlaces(2), {
            message: 'Use no more than two decimal places.',
          }),
        latitude: finiteNumber('Enter a latitude.').min(-90).max(90),
        longitude: finiteNumber('Enter a longitude.').min(-180).max(180),
        speedMps: finiteNumber('Enter a speed.')
          .positive()
          .max(200)
          .refine(hasAtMostDecimalPlaces(3), {
            message: 'Use no more than three decimal places.',
          }),
        type: z.enum(['HOME', 'WAYPOINT']),
      }),
    )
    .min(2, 'Add a Home Point and at least one waypoint.')
    .superRefine((waypoints, context) => {
      if (waypoints[0]?.type !== 'HOME') {
        context.addIssue({ code: 'custom', message: 'The first route point must be Home Point.' });
      }
      if (!waypoints.slice(1).some((waypoint) => waypoint.type === 'WAYPOINT')) {
        context.addIssue({
          code: 'custom',
          message: 'Add at least one waypoint after Home Point.',
        });
      }
    }),
});

export type FlightPlanFormValues = z.infer<typeof flightPlanFormSchema>;

export function formatDateTimeForInput(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function localDateTimeToIso(value: string): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
