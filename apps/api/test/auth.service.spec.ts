import { describe, expect, it, vi } from 'vitest';

import { AuthService } from '@api/modules/auth/auth.service';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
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

describe('AuthService current user profile', () => {
  const principal = { role: UserRole.USER, sessionId: 'session-1', userId: '1' } as const;

  function createService(users: Partial<UsersService>): AuthService {
    return new AuthService(
      users as UsersService,
      {} as PasswordHasherService,
      {} as RefreshSessionService,
      {} as TokenService,
    );
  }

  it('loads the authenticated principal profile and returns only safe fields', async () => {
    const user = createUser();
    const findCurrentUserById = vi
      .fn<UsersService['findCurrentUserById']>()
      .mockResolvedValue(user);
    const service = createService({ findCurrentUserById });

    const response = await service.getCurrentUser(principal);

    expect(findCurrentUserById).toHaveBeenCalledWith('1');
    expect(response).toEqual({
      id: '1',
      email: 'user@example.com',
      displayName: 'SkyRoute User',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
      lastLoginAt: null,
      createdAt: new Date('2026-07-19T00:00:00.000Z'),
      updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    });
    expect(response).not.toHaveProperty('passwordHash');
  });

  it('rejects a principal whose user no longer exists', async () => {
    const findCurrentUserById = vi
      .fn<UsersService['findCurrentUserById']>()
      .mockResolvedValue(null);
    const service = createService({ findCurrentUserById });

    await expect(service.getCurrentUser(principal)).rejects.toBeInstanceOf(
      InvalidAccessTokenException,
    );
  });

  it('updates only the authenticated principal display name and returns safe fields', async () => {
    const updatedUser = Object.assign(createUser(), { displayName: 'Nguyễn Minh Anh' });
    const updateDisplayName = vi
      .fn<UsersService['updateDisplayName']>()
      .mockResolvedValue(updatedUser);
    const service = createService({ updateDisplayName });

    const response = await service.updateCurrentUser(principal, {
      displayName: 'Nguyễn Minh Anh',
    });

    expect(updateDisplayName).toHaveBeenCalledWith('1', 'Nguyễn Minh Anh');
    expect(response.displayName).toBe('Nguyễn Minh Anh');
    expect(response.email).toBe('user@example.com');
    expect(response).not.toHaveProperty('passwordHash');
  });
});
