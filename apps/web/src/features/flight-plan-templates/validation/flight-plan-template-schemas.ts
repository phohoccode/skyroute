import { z } from 'zod';

import type { FlightPlanTemplateCategory } from '../types';

export const flightPlanTemplateCategories: readonly Readonly<{
  label: string;
  value: FlightPlanTemplateCategory;
}>[] = [
  { label: 'Cảnh quan', value: 'SCENIC' },
  { label: 'Ven biển', value: 'COASTAL' },
  { label: 'Đồi núi', value: 'MOUNTAIN' },
  { label: 'Đô thị', value: 'URBAN' },
  { label: 'Khác', value: 'OTHER' },
];

export const flightPlanTemplateMetadataSchema = z.object({
  category: z.enum(['SCENIC', 'COASTAL', 'MOUNTAIN', 'URBAN', 'OTHER']),
  name: z.string().trim().min(1, 'Nhập tên mẫu kế hoạch.').max(160, 'Tên tối đa 160 ký tự.'),
  description: z.string().trim().max(1000, 'Mô tả tối đa 1.000 ký tự.'),
});

export type FlightPlanTemplateMetadataValues = z.input<typeof flightPlanTemplateMetadataSchema>;

export const flightPlanTemplatePoiSchema = z.object({
  type: z.enum(['VIDEO', 'PHOTO', 'SCENIC']),
  title: z.string().trim().min(1, 'Nhập tên điểm nổi bật.').max(160, 'Tên tối đa 160 ký tự.'),
  description: z.string().trim().max(1000, 'Gợi ý tối đa 1.000 ký tự.'),
});

export type FlightPlanTemplatePoiValues = z.input<typeof flightPlanTemplatePoiSchema>;

export const flightPlanTemplateMediaMetadataSchema = z.object({
  altText: z
    .string()
    .trim()
    .min(1, 'Nhập mô tả thay thế cho ảnh.')
    .max(300, 'Mô tả thay thế tối đa 300 ký tự.'),
  caption: z.string().trim().max(1000, 'Chú thích tối đa 1.000 ký tự.'),
});

export type FlightPlanTemplateMediaMetadataValues = z.input<
  typeof flightPlanTemplateMediaMetadataSchema
>;

export const flightPlanTemplateRatingSchema = z.object({
  reviewBody: z.string().trim().max(1500, 'Nhận xét tối đa 1.500 ký tự.'),
  score: z.number().int().min(1, 'Chọn từ 1 đến 5 sao.').max(5),
  templateVersionId: z.string().min(1, 'Chọn phiên bản đã sử dụng.'),
});

export type FlightPlanTemplateRatingValues = z.input<typeof flightPlanTemplateRatingSchema>;
