import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { loginSchema } from '@api/modules/auth/dto/login.dto';
import { refreshTokenSchema } from '@api/modules/auth/dto/refresh-token.dto';

describe('login DTO', () => {
  it('trims and lowercases the email address without changing the password', () => {
    const validationPipe = new ZodValidationPipe(loginSchema);

    expect(
      validationPipe.transform({
        email: '  User@Example.COM  ',
        password: ' Password value 123! ',
      }),
    ).toEqual({
      email: 'user@example.com',
      password: ' Password value 123! ',
    });
  });

  it('rejects invalid fields and unexpected client input', () => {
    const validationPipe = new ZodValidationPipe(loginSchema);

    expect(() => validationPipe.transform({ email: 'not-an-email', password: '' })).toThrow(
      BadRequestException,
    );
    expect(() =>
      validationPipe.transform({
        email: 'user@example.com',
        password: 'password',
        role: 'ADMIN',
      }),
    ).toThrow(BadRequestException);
  });
});

describe('refresh token DTO', () => {
  it('requires exactly one non-empty refresh token', () => {
    const validationPipe = new ZodValidationPipe(refreshTokenSchema);

    expect(validationPipe.transform({ refreshToken: 'opaque-token' })).toEqual({
      refreshToken: 'opaque-token',
    });
    expect(() => validationPipe.transform({ refreshToken: '', extra: true })).toThrow(
      BadRequestException,
    );
  });
});
