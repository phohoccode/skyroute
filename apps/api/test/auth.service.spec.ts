import { describe, expect, it, vi } from 'vitest';

import { AuthService } from '@api/modules/auth/auth.service';
import { EmailAlreadyExistsException } from '@api/modules/users/email-already-exists.exception';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';
import type { UsersService } from '@api/modules/users/users.service';
import type { PasswordHasherService } from '@api/modules/auth/services/password-hasher.service';
import type { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import type { TokenService } from '@api/modules/auth/services/token.service';

function createUser(): User {
  return Object.assign(new User(), {
    id: '1',
    email: 'user@example.com',
    passwordHash: '$2b$12$stored-password-hash',
    displayName: 'SkyRoute User',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    lastLoginAt: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    deletedAt: null,
    refreshTokenSessions: [],
  });
}

describe('AuthService.register', () => {
  it('creates a default user and returns only safe fields', async () => {
    const user = createUser();
    const users = {
      ensureEmailAvailable: vi
        .fn<UsersService['ensureEmailAvailable']>()
        .mockResolvedValue(undefined),
      createRegisteredUser: vi.fn<UsersService['createRegisteredUser']>().mockResolvedValue(user),
    };
    const passwordHasher = {
      hash: vi.fn<PasswordHasherService['hash']>().mockResolvedValue('$2b$12$stored-password-hash'),
    };
    const service = new AuthService(
      users as unknown as UsersService,
      passwordHasher as unknown as PasswordHasherService,
      {} as RefreshSessionService,
      {} as TokenService,
    );

    const response = await service.register({
      email: 'user@example.com',
      password: 'Secure Password 123!',
      displayName: 'SkyRoute User',
    });

    expect(users.ensureEmailAvailable).toHaveBeenCalledWith('user@example.com');
    expect(passwordHasher.hash).toHaveBeenCalledWith('Secure Password 123!');
    expect(users.createRegisteredUser).toHaveBeenCalledWith({
      email: 'user@example.com',
      passwordHash: '$2b$12$stored-password-hash',
      displayName: 'SkyRoute User',
    });
    expect(response).toEqual({
      id: '1',
      email: 'user@example.com',
      displayName: 'SkyRoute User',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
      createdAt: new Date('2026-07-19T00:00:00.000Z'),
    });
    expect(response).not.toHaveProperty('passwordHash');
  });

  it('keeps duplicate-email errors stable when the database detects a race', async () => {
    const users = {
      ensureEmailAvailable: vi
        .fn<UsersService['ensureEmailAvailable']>()
        .mockResolvedValue(undefined),
      createRegisteredUser: vi
        .fn<UsersService['createRegisteredUser']>()
        .mockRejectedValue(new EmailAlreadyExistsException()),
    };
    const passwordHasher = {
      hash: vi.fn<PasswordHasherService['hash']>().mockResolvedValue('$2b$12$stored-password-hash'),
    };
    const service = new AuthService(
      users as unknown as UsersService,
      passwordHasher as unknown as PasswordHasherService,
      {} as RefreshSessionService,
      {} as TokenService,
    );

    await expect(
      service.register({
        email: 'user@example.com',
        password: 'Secure Password 123!',
        displayName: 'SkyRoute User',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyExistsException);
  });
});
