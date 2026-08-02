import { z } from 'zod';

import type { DroneModelInput } from '@web/features/admin/api/admin-api';

export const MAX_BULK_DRONE_MODEL_DRAFTS = 100;
export const DRONE_MODEL_BULK_JSON_MAX_BYTES = 65_536;
export const DRONE_MODEL_BULK_JSON_MAX_LENGTH = 65_536;

function positiveNumber(label: string) {
  return z
    .number({ error: `${label} phải là số.` })
    .finite({ error: `${label} phải là số hữu hạn.` })
    .positive({ error: `${label} phải lớn hơn 0.` })
    .max(100_000, { error: `${label} không được lớn hơn 100000.` });
}

export const droneModelSchema = z
  .object({
    manufacturer: z
      .string({ error: 'Nhà sản xuất phải là chuỗi.' })
      .trim()
      .min(1, 'Hãy nhập nhà sản xuất.')
      .max(120, 'Nhà sản xuất không được quá 120 ký tự.'),
    modelName: z
      .string({ error: 'Tên mẫu phải là chuỗi.' })
      .trim()
      .min(1, 'Hãy nhập tên mẫu.')
      .max(120, 'Tên mẫu không được quá 120 ký tự.'),
    version: z
      .number({ error: 'Phiên bản phải là số.' })
      .finite({ error: 'Phiên bản phải là số hữu hạn.' })
      .int({ error: 'Phiên bản phải là số nguyên.' })
      .positive({ error: 'Phiên bản phải lớn hơn 0.' }),
    weightKg: positiveNumber('Khối lượng'),
    cruiseSpeedMps: positiveNumber('Tốc độ hành trình'),
    maxSpeedMps: positiveNumber('Tốc độ tối đa'),
    maxWindSpeedMps: z
      .number({ error: 'Tốc độ gió tối đa phải là số.' })
      .finite({ error: 'Tốc độ gió tối đa phải là số hữu hạn.' })
      .min(0, { error: 'Tốc độ gió tối đa không được âm.' })
      .max(100_000, { error: 'Tốc độ gió tối đa không được lớn hơn 100000.' }),
    nominalFlightMinutes: positiveNumber('Thời gian bay danh định'),
  })
  .strict();

export type DroneModelFormValues = z.infer<typeof droneModelSchema>;

export const DRONE_MODEL_DEFAULT_VALUES: DroneModelFormValues = {
  manufacturer: '',
  modelName: '',
  version: 1,
  weightKg: 1,
  cruiseSpeedMps: 1,
  maxSpeedMps: 1,
  maxWindSpeedMps: 0,
  nominalFlightMinutes: 1,
};

export const DRONE_MODEL_BULK_JSON_SAMPLE = [
  {
    manufacturer: 'SkyRoute Demo',
    modelName: 'Survey One',
    version: 1,
    weightKg: 0.249,
    cruiseSpeedMps: 6,
    maxSpeedMps: 16,
    maxWindSpeedMps: 10.7,
    nominalFlightMinutes: 34,
  },
  {
    manufacturer: 'SkyRoute Demo',
    modelName: 'Survey Two',
    version: 1,
    weightKg: 0.135,
    cruiseSpeedMps: 6,
    maxSpeedMps: 8,
    maxWindSpeedMps: 8,
    nominalFlightMinutes: 18,
  },
] as const satisfies readonly DroneModelInput[];

export const DRONE_MODEL_BULK_JSON_SAMPLE_TEXT = JSON.stringify(
  DRONE_MODEL_BULK_JSON_SAMPLE,
  null,
  2,
);

const FIELD_LABELS: Readonly<Record<keyof DroneModelFormValues, string>> = {
  manufacturer: 'Nhà sản xuất',
  modelName: 'Tên mẫu',
  version: 'Phiên bản',
  weightKg: 'Khối lượng',
  cruiseSpeedMps: 'Tốc độ hành trình',
  maxSpeedMps: 'Tốc độ tối đa',
  maxWindSpeedMps: 'Tốc độ gió tối đa',
  nominalFlightMinutes: 'Thời gian bay danh định',
};

export type DroneModelBulkJsonResult =
  | Readonly<{ data: readonly DroneModelFormValues[]; success: true }>
  | Readonly<{ details: readonly string[]; message: string; success: false }>;

function safeFieldName(value: unknown): string {
  return String(value).slice(0, 80);
}

function uniqueKey(item: DroneModelFormValues): string {
  const normalize = (value: string) =>
    value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-US');
  return `${normalize(item.manufacturer)}\u0000${normalize(item.modelName)}\u0000${item.version}`;
}

function itemValidationDetails(index: number, value: unknown): readonly string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [`Mẫu số ${index + 1}: Mỗi phần tử phải là một object mẫu drone.`];
  }
  const result = droneModelSchema.safeParse(value);
  if (result.success) return [];

  const unknownFields = result.error.issues.flatMap((issue) =>
    issue.code === 'unrecognized_keys' ? issue.keys.map(safeFieldName) : [],
  );
  const fieldIssues = result.error.issues
    .filter((issue) => issue.code !== 'unrecognized_keys')
    .map((issue) => {
      const field = issue.path[0];
      const label =
        typeof field === 'string' && field in FIELD_LABELS
          ? FIELD_LABELS[field as keyof DroneModelFormValues]
          : 'Dữ liệu';
      return `Mẫu số ${index + 1} - ${label}: ${issue.message}`;
    });
  return [
    ...(unknownFields.length === 0
      ? []
      : [
          `Mẫu số ${index + 1} có trường không được hỗ trợ: ${unknownFields.slice(0, 10).join(', ')}.`,
        ]),
    ...fieldIssues,
  ];
}

export function parseDroneModelBulkJson(text: string): DroneModelBulkJsonResult {
  if (new TextEncoder().encode(text).byteLength > DRONE_MODEL_BULK_JSON_MAX_BYTES) {
    return {
      details: [],
      message: 'JSON quá dài. Hãy giữ nội dung dưới 64 KB.',
      success: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return {
      details: [],
      message: 'JSON chưa đúng cú pháp. Kiểm tra dấu phẩy, dấu ngoặc hoặc dấu ngoặc kép.',
      success: false,
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      details: [],
      message: 'Hãy bọc các mẫu drone trong một mảng JSON, kể cả khi chỉ có một mẫu.',
      success: false,
    };
  }
  if (parsed.length === 0) {
    return { details: [], message: 'Danh sách chưa có mẫu drone nào.', success: false };
  }
  if (parsed.length > MAX_BULK_DRONE_MODEL_DRAFTS) {
    return {
      details: [],
      message: `Mỗi lần chỉ có thể tạo tối đa ${MAX_BULK_DRONE_MODEL_DRAFTS} mẫu drone.`,
      success: false,
    };
  }

  const details = parsed.flatMap((value, index) => itemValidationDetails(index, value));
  if (details.length > 0) {
    return {
      details: Array.from(new Set(details)).slice(0, 50),
      message: 'Không thể kiểm tra danh sách vì một số mẫu chưa hợp lệ.',
      success: false,
    };
  }

  const items = parsed.map((value) => droneModelSchema.parse(value));
  const firstIndexByKey = new Map<string, number>();
  const duplicateDetails: string[] = [];
  items.forEach((item, index) => {
    const key = uniqueKey(item);
    const firstIndex = firstIndexByKey.get(key);
    if (firstIndex === undefined) firstIndexByKey.set(key, index);
    else
      duplicateDetails.push(
        `Mẫu số ${index + 1} trùng nhà sản xuất, tên mẫu và phiên bản với mẫu số ${firstIndex + 1}.`,
      );
  });
  if (duplicateDetails.length > 0) {
    return {
      details: duplicateDetails,
      message: 'Danh sách có mẫu drone bị trùng.',
      success: false,
    };
  }

  return { data: items, success: true };
}
