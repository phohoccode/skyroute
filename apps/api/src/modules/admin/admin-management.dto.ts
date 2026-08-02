import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

const id = z.string().regex(/^[1-9]\d*$/);
const optionalNote = z.string().trim().max(500).optional();
const reasonCode = z.enum(['SECURITY', 'POLICY', 'REQUESTED', 'OTHER']);
const expectedUpdatedAt = z.string().datetime({ offset: true });

export const adminStatusActionSchema = z
  .object({ reasonCode, note: optionalNote, expectedUpdatedAt })
  .strict();
export type AdminStatusActionDto = z.output<typeof adminStatusActionSchema>;

const decimal = z.coerce.number().finite().positive().max(100000);
export const createDroneModelSchema = z
  .object({
    manufacturer: z.string().trim().min(1).max(120),
    modelName: z.string().trim().min(1).max(120),
    version: z.coerce.number().int().positive(),
    weightKg: decimal,
    cruiseSpeedMps: decimal,
    maxSpeedMps: decimal,
    maxWindSpeedMps: z.coerce.number().finite().min(0).max(100000),
    nominalFlightMinutes: decimal,
  })
  .strict();
export type CreateDroneModelDto = z.output<typeof createDroneModelSchema>;
export const MAX_BULK_DRONE_MODEL_DRAFTS = 100;
export const bulkCreateDroneModelDraftsSchema = z
  .object({
    items: z
      .array(createDroneModelSchema)
      .min(1, 'At least one drone model is required')
      .max(
        MAX_BULK_DRONE_MODEL_DRAFTS,
        `At most ${MAX_BULK_DRONE_MODEL_DRAFTS} drone models can be created at once`,
      ),
  })
  .strict();
export type BulkCreateDroneModelDraftsDto = z.output<typeof bulkCreateDroneModelDraftsSchema>;
export const updateDroneModelSchema = createDroneModelSchema
  .omit({ manufacturer: true, modelName: true, version: true })
  .extend({ expectedUpdatedAt })
  .partial({
    weightKg: true,
    cruiseSpeedMps: true,
    maxSpeedMps: true,
    maxWindSpeedMps: true,
    nominalFlightMinutes: true,
  })
  .strict();
export type UpdateDroneModelDto = z.output<typeof updateDroneModelSchema>;
export const createDroneModelVersionSchema = createDroneModelSchema
  .pick({ version: true })
  .extend({ expectedUpdatedAt })
  .strict();
export type CreateDroneModelVersionDto = z.output<typeof createDroneModelVersionSchema>;
export const droneModelActionSchema = z.object({ expectedUpdatedAt }).strict();
export type DroneModelActionDto = z.output<typeof droneModelActionSchema>;

export const adminListUsersQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(25),
    search: z.string().trim().max(120).optional(),
    role: z.enum(['USER', 'ADMIN']).optional(),
    status: z.enum(['ACTIVE', 'LOCKED', 'ARCHIVED']).optional(),
  })
  .strict();
export type AdminListUsersQuery = z.output<typeof adminListUsersQuerySchema>;
export const adminListDroneModelsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(25),
    search: z.string().trim().max(120).optional(),
    manufacturer: z.string().trim().max(120).optional(),
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
  })
  .strict();
export type AdminListDroneModelsQuery = z.output<typeof adminListDroneModelsQuerySchema>;

export function assertAdminId(value: string): string {
  const result = id.safeParse(value);
  if (!result.success)
    throw new BadRequestException({
      code: API_ERROR_CODES.BAD_REQUEST,
      message: 'Resource id must be a positive integer.',
    });
  return result.data;
}
