import { describe, expect, it, vi } from 'vitest';

import {
  AccountArchivedException,
  AccountLockedException,
  InvalidCredentialsException,
} from '@api/modules/auth/auth.exceptions';
import { AuthService } from '@api/modules/auth/auth.service';
import type { PasswordHasherService } from '@api/modules/auth/services/password-hasher.service';
import type { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import type { TokenService } from '@api/modules/auth/services/token.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';
import type { UsersService } from '@api/modules/users/users.service';

function createUser(status = UserStatus.ACTIVE): User {
  return Object.assign(new User(), {
    id: '1',
    email: 'user@example.com',
    passwordHash: '$2b$12$stored-password-hash',
    displayName: 'SkyRoute User',
    role: UserRole.USER,
    status,
    lastLoginAt: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    deletedAt: null,
    refreshTokenSessions: [],
  });
}

function createDependencies(user: User | null, passwordMatches: boolean) {
  const users = {
    findForAuthentication: vi.fn<UsersService['findForAuthentication']>().mockResolvedValue(user),
    recordSuccessfulLogin: vi
      .fn<UsersService['recordSuccessfulLogin']>()
      .mockResolvedValue(undefined),
  };
  const passwordHasher = {
    verify: vi.fn<PasswordHasherService['verify']>().mockResolvedValue(passwordMatches),
  };
  const refreshSessions = {
    create: vi.fn<RefreshSessionService['create']>().mockResolvedValue({
      refreshToken: 'opaque-refresh-token',
      session: { id: '42' },
    } as Awaited<ReturnType<RefreshSessionService['create']>>),
  };
  const tokens = {
    issueAccessToken: vi.fn<TokenService['issueAccessToken']>().mockReturnValue({
      accessToken: 'signed-access-token',
      expiresIn: 900,
    }),
  };

  return { users, passwordHasher, refreshSessions, tokens };
}

describe('AuthService.login', () => {
  it('verifies the password, records login, creates a session, and returns safe fields', async () => {
    const user = createUser();
    const dependencies = createDependencies(user, true);
    const service = new AuthService(
      dependencies.users as unknown as UsersService,
      dependencies.passwordHasher as unknown as PasswordHasherService,
      dependencies.refreshSessions as unknown as RefreshSessionService,
      dependencies.tokens as unknown as TokenService,
    );

    await expect(
      service.login({ email: 'user@example.com', password: 'Secure Password 123!' }),
    ).resolves.toEqual({
      accessToken: 'signed-access-token',
      refreshToken: 'opaque-refresh-token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: {
        id: '1',
        email: 'user@example.com',
        displayName: 'SkyRoute User',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      },
    });
    expect(dependencies.passwordHasher.verify).toHaveBeenCalledWith(
      'Secure Password 123!',
      '$2b$12$stored-password-hash',
    );
    expect(dependencies.refreshSessions.create).toHaveBeenCalledWith('1');
    expect(dependencies.users.recordSuccessfulLogin).toHaveBeenCalledWith('1', expect.any(Date));
  });

  it.each([
    [null, false],
    [createUser(), false],
  ])(
    'returns the same error for unknown email and incorrect password',
    async (user, passwordMatches) => {
      const dependencies = createDependencies(user, passwordMatches);
      const service = new AuthService(
        dependencies.users as unknown as UsersService,
        dependencies.passwordHasher as unknown as PasswordHasherService,
        dependencies.refreshSessions as unknown as RefreshSessionService,
        dependencies.tokens as unknown as TokenService,
      );

      await expect(
        service.login({ email: 'user@example.com', password: 'incorrect-password' }),
      ).rejects.toBeInstanceOf(InvalidCredentialsException);
      expect(dependencies.refreshSessions.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    [UserStatus.LOCKED, AccountLockedException],
    [UserStatus.ARCHIVED, AccountArchivedException],
  ])('refuses %s users without creating a session', async (status, exception) => {
    const dependencies = createDependencies(createUser(status), true);
    const service = new AuthService(
      dependencies.users as unknown as UsersService,
      dependencies.passwordHasher as unknown as PasswordHasherService,
      dependencies.refreshSessions as unknown as RefreshSessionService,
      dependencies.tokens as unknown as TokenService,
    );

    await expect(
      service.login({ email: 'user@example.com', password: 'Secure Password 123!' }),
    ).rejects.toBeInstanceOf(exception);
    expect(dependencies.refreshSessions.create).not.toHaveBeenCalled();
  });
});
