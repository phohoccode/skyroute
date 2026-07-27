import { z } from 'zod';

const decimalNumber = (minimum: number, maximum: number, label: string) =>
  z
    .number({ error: `Vui lòng nhập ${label.toLocaleLowerCase('vi-VN')}.` })
    .finite(`${label} phải là một số.`)
    .min(minimum, `${label} phải ít nhất là ${minimum}.`)
    .max(maximum, `${label} không được lớn hơn ${maximum}.`);

const requiredName = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập tên.')
  .max(120, 'Tên không được dài quá 120 ký tự.');

export const droneFormSchema = z
  .object({
    mode: z.enum(['STANDARD', 'CUSTOM']),
    displayName: requiredName,
    droneModelId: z.string(),
    weightKg: decimalNumber(0.001, 100, 'Khối lượng'),
    cruiseSpeedMps: decimalNumber(0.001, 100, 'Tốc độ hành trình'),
    maxSpeedMps: decimalNumber(0.001, 200, 'Tốc độ tối đa'),
    maxWindSpeedMps: decimalNumber(0, 100, 'Tốc độ gió tối đa'),
    nominalFlightMinutes: decimalNumber(0.001, 480, 'Thời gian bay danh định'),
  })
  .superRefine((value, context) => {
    if (value.mode === 'STANDARD' && !/^[1-9]\d*$/.test(value.droneModelId)) {
      context.addIssue({
        code: 'custom',
        message: 'Vui lòng chọn mẫu drone đang hoạt động.',
        path: ['droneModelId'],
      });
    }

    if (value.mode === 'CUSTOM' && value.maxSpeedMps < value.cruiseSpeedMps) {
      context.addIssue({
        code: 'custom',
        message: 'Tốc độ tối đa phải lớn hơn hoặc bằng tốc độ hành trình.',
        path: ['maxSpeedMps'],
      });
    }
  });

export const batteryFormSchema = z.object({
  userDroneId: z.string().regex(/^[1-9]\d*$/, 'Vui lòng chọn drone đang hoạt động.'),
  name: requiredName,
  capacityMilliampHours: decimalNumber(0.001, 10_000_000, 'Dung lượng danh định').refine(
    (value) => Number.isInteger(value * 1_000),
    'Dung lượng danh định chỉ được có tối đa 3 chữ số thập phân.',
  ),
  healthPercent: decimalNumber(0, 100, 'Sức khỏe pin').refine(
    (value) => Number.isInteger(value * 100),
    'Sức khỏe pin chỉ được có tối đa 2 chữ số thập phân.',
  ),
  cycleCount: z
    .number()
    .int('Số chu kỳ phải là số nguyên.')
    .min(0, 'Số chu kỳ không được âm.')
    .max(1_000_000, 'Số chu kỳ không được vượt quá 1.000.000.')
    .optional(),
});
