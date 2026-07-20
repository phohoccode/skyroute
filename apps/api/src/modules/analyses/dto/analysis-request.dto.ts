import { z } from 'zod';

export const analysisRequestSchema = z
  .object({
    expectedRouteVersion: z.number().int().min(0).optional(),
  })
  .strict()
  .default({});

export type AnalysisRequestDto = z.output<typeof analysisRequestSchema>;
