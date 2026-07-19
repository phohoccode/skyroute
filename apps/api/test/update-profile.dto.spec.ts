import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { updateProfileSchema } from '@api/modules/auth/dto/update-profile.dto';

const validationPipe = new ZodValidationPipe(updateProfileSchema);

describe('update profile DTO', () => {
  it('trims the only allowed profile field', () => {
    expect(validationPipe.transform({ displayName: '  SkyRoute Pilot  ' })).toEqual({
      displayName: 'SkyRoute Pilot',
    });
  });

  it.each([
    {},
    { displayName: '   ' },
    { displayName: 'x'.repeat(121) },
    { displayName: 'SkyRoute Pilot', role: 'ADMIN' },
    { displayName: 'SkyRoute Pilot', status: 'ACTIVE' },
    { displayName: 'SkyRoute Pilot', email: 'new@example.com' },
  ])('rejects empty, invalid, and client-controlled input', (input) => {
    expect(() => validationPipe.transform(input)).toThrow(BadRequestException);
  });
});
