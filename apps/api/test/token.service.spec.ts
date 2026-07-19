import { sign } from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';

import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { TokenService } from '@api/modules/auth/services/token.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

const secret = 'token-service-test-secret-at-least-32-characters';

function createService(): TokenService {
  return new TokenService({
    accessSecret: secret,
    accessTtlSeconds: 900,
    refreshTtlSeconds: 2_592_000,
  });
}

function createUser(): User {
  return Object.assign(new User(), {
    id: '1',
    email: 'user@example.com',
    displayName: 'SkyRoute User',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
  });
}

describe('TokenService access tokens', () => {
  it('signs HS256 access tokens with the required subject and session claims', () => {
    const service = createService();
    const issued = service.issueAccessToken(createUser(), '42');

    expect(service.verifyAccessToken(`Bearer ${issued.accessToken}`)).toEqual({
      userId: '1',
      sessionId: '42',
      role: UserRole.USER,
    });
  });

  it('rejects missing, malformed, expired, non-Bearer, and invalid-claim access tokens', () => {
    const service = createService();
    const expired = sign({ role: UserRole.USER, sid: '42' }, secret, {
      algorithm: 'HS256',
      subject: '1',
      expiresIn: -1,
    });
    const wrongSignature = sign(
      { role: UserRole.USER, sid: '42' },
      'different-token-service-test-secret-at-least-32-characters',
      {
        algorithm: 'HS256',
        subject: '1',
        expiresIn: 900,
      },
    );

    expect(() => service.verifyAccessToken(undefined)).toThrow(InvalidAccessTokenException);
    expect(() => service.verifyAccessToken('Basic credentials')).toThrow(
      InvalidAccessTokenException,
    );
    expect(() => service.verifyAccessToken(`Bearer ${expired}`)).toThrow(
      InvalidAccessTokenException,
    );
    expect(() => service.verifyAccessToken(`Bearer ${wrongSignature}`)).toThrow(
      InvalidAccessTokenException,
    );
    for (const token of [
      sign({ role: UserRole.USER }, secret, {
        algorithm: 'HS256',
        subject: '1',
        expiresIn: 900,
      }),
      sign({ role: UserRole.USER, sid: '42' }, secret, { algorithm: 'HS256', expiresIn: 900 }),
      sign({ role: 'MANAGER', sid: '42' }, secret, {
        algorithm: 'HS256',
        subject: '1',
        expiresIn: 900,
      }),
      sign({ role: UserRole.USER, sid: '42' }, secret, {
        algorithm: 'HS384',
        subject: '1',
        expiresIn: 900,
      }),
    ]) {
      expect(() => service.verifyAccessToken(`Bearer ${token}`)).toThrow(
        InvalidAccessTokenException,
      );
    }
  });
});
