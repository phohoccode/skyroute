import { z } from 'zod';

import { ROUTE_COORDINATE_LIMITS } from './route-coordinate';

const numericId = z.string().regex(/^[1-9]\d*$/, 'Chọn một tùy chọn đang hoạt động.');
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
  .min(1, 'Chọn ngày giờ dự kiến.')
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Chọn ngày giờ địa phương hợp lệ.');

export const flightPlanFormSchema = z.object({
  batteryId: numericId,
  name: z.string().trim().min(1, 'Nhập tên kế hoạch bay.').max(160),
  reservePercent: finiteNumber('Nhập tỷ lệ dự phòng.').min(0).max(100),
  scheduledAt: localDateTime,
  userDroneId: numericId,
  waypoints: z
    .array(
      z.object({
        altitudeMeters: finiteNumber('Nhập độ cao.')
          .min(0)
          .max(10_000)
          .refine(hasAtMostDecimalPlaces(3), {
            message: 'Chỉ được dùng tối đa 3 chữ số thập phân.',
          }),
        clientId: z.string().min(1),
        hoverSeconds: finiteNumber('Nhập số giây bay treo.')
          .min(0)
          .max(86_400)
          .refine(hasAtMostDecimalPlaces(2), {
            message: 'Chỉ được dùng tối đa 2 chữ số thập phân.',
          }),
        latitude: finiteNumber('Nhập vĩ độ.')
          .min(ROUTE_COORDINATE_LIMITS.latitude.minimum)
          .max(ROUTE_COORDINATE_LIMITS.latitude.maximum),
        longitude: finiteNumber('Nhập kinh độ.')
          .min(ROUTE_COORDINATE_LIMITS.longitude.minimum)
          .max(ROUTE_COORDINATE_LIMITS.longitude.maximum),
        speedMps: finiteNumber('Nhập tốc độ.')
          .positive()
          .max(200)
          .refine(hasAtMostDecimalPlaces(3), {
            message: 'Chỉ được dùng tối đa 3 chữ số thập phân.',
          }),
        type: z.enum(['HOME', 'WAYPOINT']),
      }),
    )
    .min(2, 'Hãy thêm điểm xuất phát và ít nhất một điểm hành trình.')
    .superRefine((waypoints, context) => {
      if (waypoints[0]?.type !== 'HOME') {
        context.addIssue({
          code: 'custom',
          message: 'Điểm đầu tiên của lộ trình phải là điểm xuất phát.',
        });
      }
      if (!waypoints.slice(1).some((waypoint) => waypoint.type === 'WAYPOINT')) {
        context.addIssue({
          code: 'custom',
          message: 'Hãy thêm ít nhất một điểm hành trình sau điểm xuất phát.',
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
