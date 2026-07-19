import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { registerSchema } from '@api/modules/auth/dto/register.dto';

const validationPipe = new ZodValidationPipe(registerSchema);

describe('register DTO', () => {
  it('trims display names and normalizes email addresses to lowercase', () => {
    expect(
      validationPipe.transform({
        email: '  User@Example.COM  ',
        password: 'Secure Password 123!',
        displayName: '  SkyRoute User  ',
      }),
    ).toEqual({
      email: 'user@example.com',
      password: 'Secure Password 123!',
      displayName: 'SkyRoute User',
    });
  });

  it.each([
    {
      email: 'not-an-email',
      password: 'Secure Password 123!',
      displayName: 'SkyRoute User',
    },
    {
      email: `${'a'.repeat(310)}@example.com`,
      password: 'Secure Password 123!',
      displayName: 'SkyRoute User',
    },
    {
      email: 'user@example.com',
      password: 'short',
      displayName: 'SkyRoute User',
    },
    {
      email: 'user@example.com',
      password: 'Secure Password 123!',
      displayName: '   ',
    },
  ])('rejects invalid registration input', (input) => {
    expect(() => validationPipe.transform(input)).toThrow(BadRequestException);
  });

  it('rejects client-controlled identity fields', () => {
    expect(() =>
      validationPipe.transform({
        email: 'user@example.com',
        password: 'Secure Password 123!',
        displayName: 'SkyRoute User',
        role: 'ADMIN',
      }),
    ).toThrow(BadRequestException);
  });
});
