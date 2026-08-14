import { describe, expect, it } from 'vitest';

import {
  reportReviewSchema,
  reportTemplateSchema,
} from '@api/modules/flight-plan-templates/dto/flight-plan-template-moderation.dto';

describe('flight plan template report DTOs', () => {
  it('accepts the target-specific reason taxonomy and trims details', () => {
    expect(reportTemplateSchema.parse({ reason: 'PRIVACY', details: '  context  ' })).toEqual({
      reason: 'PRIVACY',
      details: 'context',
    });
    expect(reportReviewSchema.parse({ reason: 'HARASSMENT_OR_ABUSE' })).toEqual({
      reason: 'HARASSMENT_OR_ABUSE',
    });
    expect(reportTemplateSchema.safeParse({ reason: 'HARASSMENT_OR_ABUSE' }).success).toBe(false);
    expect(reportReviewSchema.safeParse({ reason: 'PRIVACY' }).success).toBe(false);
  });

  it('requires plain-text details for OTHER and rejects mass assignment', () => {
    expect(reportTemplateSchema.safeParse({ reason: 'OTHER', details: '  ' }).success).toBe(false);
    expect(
      reportReviewSchema.safeParse({
        reason: 'OTHER',
        details: 'Specific context',
        reporterUserId: '9',
      }).success,
    ).toBe(false);
    expect(
      reportReviewSchema.safeParse({ reason: 'OTHER', details: 'x'.repeat(1001) }).success,
    ).toBe(false);
  });
});
