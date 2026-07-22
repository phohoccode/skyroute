import { z } from 'zod';

import { AuditAction, AuditEntityType, AuditResult } from './entities/audit-log.enums';

const id = z.string().regex(/^[1-9]\d*$/);

export const auditListQuerySchema = z
  .object({
    action: z.nativeEnum(AuditAction).optional(),
    actorId: id.optional(),
    actorSearch: z.string().trim().min(1).max(120).optional(),
    changedField: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[A-Za-z0-9_.[\]-]+$/)
      .optional(),
    dateFrom: z.string().datetime({ offset: true }).optional(),
    dateTo: z.string().datetime({ offset: true }).optional(),
    entityId: z.string().trim().min(1).max(80).optional(),
    entityType: z.nativeEnum(AuditEntityType).optional(),
    method: z.enum(['DELETE', 'PATCH', 'POST', 'PUT']).optional(),
    module: z.enum(['DRONE_MODELS', 'RESTRICTED_ZONES', 'SAFETY_RULES', 'USERS']).optional(),
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(25),
    path: z.string().trim().min(1).max(256).optional(),
    requestId: z.string().trim().min(1).max(128).optional(),
    result: z.nativeEnum(AuditResult).optional(),
    search: z.string().trim().min(1).max(120).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.dateFrom && value.dateTo && Date.parse(value.dateFrom) > Date.parse(value.dateTo)) {
      context.addIssue({
        code: 'custom',
        message: 'dateFrom must be before or equal to dateTo',
        path: ['dateFrom'],
      });
    }
  });

export type AuditListQuery = z.output<typeof auditListQuerySchema>;

export function assertAuditId(value: string): string {
  return id.parse(value);
}
