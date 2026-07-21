import { z } from 'zod';

const expectedUpdatedAt = z.string().datetime({ offset: true });
const dateTime = z.string().datetime({ offset: true });
const nullableDateTime = dateTime.nullable().optional();
const nullableAltitude = z.number().finite().min(-1000).max(100000).nullable().optional();

export const restrictedZoneInputSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    code: z.string().trim().min(1).max(160),
    version: z.number().int().positive().max(1_000_000),
    description: z.string().trim().max(10_000).nullable().optional(),
    restrictionType: z.enum(['PROHIBITED', 'WARNING']),
    severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
    source: z.string().trim().min(1).max(160),
    sourceReference: z.string().trim().url().max(2048).nullable().optional(),
    effectiveFrom: dateTime,
    effectiveTo: nullableDateTime,
    altitudeFloorM: nullableAltitude,
    altitudeCeilingM: nullableAltitude,
    geometry: z.unknown(),
  })
  .strict();
export type RestrictedZoneInputDto = z.output<typeof restrictedZoneInputSchema>;

export const updateRestrictedZoneSchema = restrictedZoneInputSchema
  .omit({ code: true, source: true, version: true })
  .extend({ expectedUpdatedAt })
  .strict();
export type UpdateRestrictedZoneDto = z.output<typeof updateRestrictedZoneSchema>;

export const restrictedZoneActionSchema = z
  .object({ expectedUpdatedAt, expectedGeometryHash: z.string().length(64).optional() })
  .strict();
export type RestrictedZoneActionDto = z.output<typeof restrictedZoneActionSchema>;

export const createRestrictedZoneVersionSchema = z
  .object({ expectedUpdatedAt, version: z.number().int().positive().max(1_000_000) })
  .strict();
export type CreateRestrictedZoneVersionDto = z.output<typeof createRestrictedZoneVersionSchema>;

export const listRestrictedZonesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(25),
    search: z.string().trim().max(160).optional(),
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
    restrictionType: z.enum(['PROHIBITED', 'WARNING']).optional(),
    source: z.string().trim().max(160).optional(),
    activeAt: dateTime.optional(),
    sort: z.enum(['name', 'newest', 'updated']).default('updated'),
  })
  .strict();
export type ListRestrictedZonesQuery = z.output<typeof listRestrictedZonesQuerySchema>;

export const restrictedZoneImportSchema = z
  .object({ geoJson: z.unknown(), previewHash: z.string().length(64).optional() })
  .strict();
export type RestrictedZoneImportDto = z.output<typeof restrictedZoneImportSchema>;
