import { z } from 'zod';

import { customDroneSpecsSchema } from './custom-drone-specs.dto';

const droneModelIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');
const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(120, 'must contain at most 120 characters');

export const createUserDroneSchema = z
  .object({
    displayName: displayNameSchema,
    droneModelId: droneModelIdSchema.optional(),
    customSpecs: customDroneSpecsSchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    const usesStandardModel = input.droneModelId !== undefined;
    const usesCustomSpecs = input.customSpecs !== undefined;

    if (usesStandardModel === usesCustomSpecs) {
      context.addIssue({
        code: 'custom',
        message: 'provide exactly one of droneModelId or customSpecs',
      });
    }
  });

export type CreateUserDroneDto = z.output<typeof createUserDroneSchema>;
