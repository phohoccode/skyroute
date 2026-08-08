import { z } from 'zod';

export const flightPlanTemplateMetadataSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên mẫu kế hoạch.').max(160, 'Tên tối đa 160 ký tự.'),
  description: z.string().trim().max(1000, 'Mô tả tối đa 1.000 ký tự.'),
});

export type FlightPlanTemplateMetadataValues = z.input<typeof flightPlanTemplateMetadataSchema>;
