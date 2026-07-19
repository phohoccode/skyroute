import { z } from 'zod';

import { customDroneSpecsSchema } from './custom-drone-specs.dto';

const droneModelIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');
const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(120, 'must contain at most 120 characters');

export const updateUserDroneSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    droneModelId: droneModelIdSchema.optional(),
    customSpecs: customDroneSpecsSchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      input.displayName === undefined &&
      input.droneModelId === undefined &&
      input.customSpecs === undefined
    ) {
      context.addIssue({ code: 'custom', message: 'provide at least one updatable field' });
    }

    if (input.droneModelId !== undefined && input.customSpecs !== undefined) {
      context.addIssue({
        code: 'custom',
        message: 'droneModelId and customSpecs cannot be provided together',
      });
    }
  });

export type UpdateUserDroneDto = z.output<typeof updateUserDroneSchema>;
