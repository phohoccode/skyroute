import { z } from 'zod';

import { ApiClientError } from '@web/features/auth/api/api-client';

const optionalDecimal = (label: string, minimum: number, maximum: number, decimalPlaces: number) =>
  z
    .string()
    .trim()
    .refine((value) => value.length === 0 || Number.isFinite(Number(value)), {
      message: `${label} phải là một số.`,
    })
    .refine(
      (value) => value.length === 0 || (Number(value) >= minimum && Number(value) <= maximum),
      { message: `${label} phải nằm trong khoảng ${minimum} đến ${maximum}.` },
    )
    .refine(
      (value) => {
        if (value.length === 0) return true;
        const factor = 10 ** decimalPlaces;
        return Math.abs(Number(value) * factor - Math.round(Number(value) * factor)) < 1e-7;
      },
      { message: `${label} chỉ được có tối đa ${decimalPlaces} chữ số thập phân.` },
    );

const validLocalDateTime = z
  .string()
  .min(1, 'Nhập thời gian bắt đầu chuyến bay thực tế.')
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Nhập ngày giờ hợp lệ.');

const optionalLocalDateTime = z
  .string()
  .refine(
    (value) => value.length === 0 || !Number.isNaN(new Date(value).getTime()),
    'Nhập ngày giờ hợp lệ.',
  );

export const manualFlightLogSchema = z
  .object({
    actualBatteryEndPercent: optionalDecimal('Pin lúc kết thúc', 0, 100, 2),
    actualBatteryStartPercent: optionalDecimal('Pin lúc bắt đầu', 0, 100, 2),
    actualDistanceMeters: optionalDecimal('Quãng đường thực tế', 0, 9_999_999_999.999, 3),
    analysisId: z.string(),
    endedAt: optionalLocalDateTime,
    flightPlanId: z.string().min(1, 'Chọn kế hoạch bay.'),
    notes: z.string().max(4_000, 'Ghi chú không được dài quá 4.000 ký tự.'),
    startedAt: validLocalDateTime,
    title: z
      .string()
      .trim()
      .min(1, 'Nhập tiêu đề.')
      .max(160, 'Tiêu đề không được dài quá 160 ký tự.'),
  })
  .superRefine((value, context) => {
    if (
      value.endedAt.length > 0 &&
      !Number.isNaN(new Date(value.startedAt).getTime()) &&
      new Date(value.endedAt) <= new Date(value.startedAt)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
        path: ['endedAt'],
      });
    }
    if (
      value.actualBatteryStartPercent.length > 0 &&
      value.actualBatteryEndPercent.length > 0 &&
      Number(value.actualBatteryEndPercent) > Number(value.actualBatteryStartPercent)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Pin lúc kết thúc không được cao hơn pin lúc bắt đầu.',
        path: ['actualBatteryEndPercent'],
      });
    }
  });

export type ManualFlightLogFormValues = z.infer<typeof manualFlightLogSchema>;

export const csvUploadSchema = z.object({
  file: z.custom<File>((value) => value instanceof File, 'Hãy chọn tệp CSV trước khi tải lên.'),
  flightPlanId: z.string().trim().min(1, 'Chọn kế hoạch bay.'),
  notes: z.string().trim().max(4_000, 'Ghi chú không được dài quá 4.000 ký tự.'),
  title: z
    .string()
    .trim()
    .max(160, 'Tiêu đề không được dài quá 160 ký tự.')
    .refine((value) => value.length === 0 || value.trim().length > 0, 'Nhập tiêu đề hợp lệ.'),
});

export type CsvUploadField = keyof z.infer<typeof csvUploadSchema>;

export function getManualServerFieldError(
  error: unknown,
): Readonly<{ field: keyof ManualFlightLogFormValues; message: string }> | null {
  if (!(error instanceof ApiClientError)) return null;
  if (error.options.code === 'FLIGHT_LOG_INVALID_TIMESTAMP_RANGE') {
    return { field: 'endedAt', message: 'Thời gian kết thúc phải sau thời gian bắt đầu.' };
  }
  if (error.options.code === 'FLIGHT_LOG_INVALID_BATTERY_RANGE') {
    return {
      field: 'actualBatteryEndPercent',
      message: 'Pin lúc kết thúc không được cao hơn pin lúc bắt đầu.',
    };
  }
  return null;
}

export function getUploadFileServerError(error: unknown): string | null {
  if (!(error instanceof ApiClientError)) return null;
  const messages: Readonly<Record<string, string>> = {
    FLIGHT_LOG_UPLOAD_FILE_REQUIRED: 'Hãy chọn tệp CSV trước khi tải lên.',
    FLIGHT_LOG_UPLOAD_FILENAME_INVALID: 'Tên tệp không hợp lệ. Hãy đổi tên tệp rồi thử lại.',
    FLIGHT_LOG_UPLOAD_MIME_UNSUPPORTED: 'Tệp này không đúng định dạng. Hãy chọn tệp CSV.',
    FLIGHT_LOG_UPLOAD_TOO_LARGE: 'Tệp CSV vượt quá dung lượng cho phép.',
  };
  return messages[error.options.code] ?? null;
}

export function optionalNumber(value: string): number | undefined {
  if (value.trim().length === 0) return undefined;
  return Number(value);
}
