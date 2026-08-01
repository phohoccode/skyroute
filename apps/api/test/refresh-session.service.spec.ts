import { describe, expect, it } from 'vitest';
import type { DataSource, EntityTarget, ObjectLiteral, Repository } from 'typeorm';

import {
  ExpiredRefreshTokenException,
  InvalidAccessTokenException,
  InvalidCurrentPasswordException,
  PasswordReuseNotAllowedException,
  RevokedRefreshTokenException,
} from '@api/modules/auth/auth.exceptions';
import { RefreshTokenSession } from '@api/modules/auth/entities/refresh-token-session.entity';
import { PasswordHasherService } from '@api/modules/auth/services/password-hasher.service';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

const tokenConfig = {
  accessSecret: 'refresh-session-test-secret-at-least-32-characters',
  accessTtlSeconds: 900,
  refreshTtlSeconds: 2_592_000,
};

function createUser(): User {
  return Object.assign(new User(), {
    id: '1',
    email: 'pilot@example.com',
    passwordHash: '$2b$04$EYx0N1NTQvQmc1Es4MyO2Ob5SMTd15sTGIGhiSQBQzBv9vOBwcjnG',
    displayName: 'SkyRoute Pilot',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    lastLoginAt: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    deletedAt: null,
    refreshTokenSessions: [],
  });
}

type SessionState = Readonly<{
  sessions: RefreshTokenSession[];
  user: User;
}>;

function createSessionService(): Readonly<{
  service: RefreshSessionService;
  state: SessionState;
  tokens: TokenService;
}> {
  const state: SessionState = { sessions: [], user: createUser() };
  let sessionSequence = 0;
  let transactionTail = Promise.resolve();

  const getSession = (
    conditions: Readonly<Record<string, unknown>>,
  ): RefreshTokenSession | null => {
    return (
      state.sessions.find((session) => {
        return Object.entries(conditions).every(([key, value]) => {
          if (key === 'tokenHash') {
            return session.tokenHash === value;
          }

          if (key === 'sessionId') {
            return session.id === value;
          }

          if (key === 'userId') {
            return session.userId === value;
          }

          return true;
        });
      }) ?? null
    );
  };

  const createSessionQueryBuilder = () => {
    const conditions: Record<string, unknown> = {};
    let updateValues: Readonly<Record<string, unknown>> | undefined;
    let updateMode = false;

    const queryBuilder = {
      addSelect: () => queryBuilder,
      andWhere: (condition: string, parameters?: Readonly<Record<string, unknown>>) => {
        if (condition.includes('user_id') && parameters?.userId !== undefined) {
          conditions.userId = parameters.userId;
        }
        if (condition.includes('session.id') && parameters?.sessionId !== undefined) {
          conditions.sessionId = parameters.sessionId;
        }
        if (condition.includes('session.token_hash') && parameters?.tokenHash !== undefined) {
          conditions.tokenHash = parameters.tokenHash;
        }
        return queryBuilder;
      },
      createQueryBuilder: () => queryBuilder,
      execute: () => {
        if (!updateMode || updateValues === undefined) {
          return Promise.resolve({ affected: 0 });
        }

        const values = updateValues;

        const matchingSessions = state.sessions.filter((session) => {
          const matchesSession =
            conditions.sessionId === undefined || session.id === conditions.sessionId;
          const matchesUser =
            conditions.userId === undefined || session.userId === conditions.userId;
          const requiresActive = values.revokedAt !== undefined;

          return matchesSession && matchesUser && (!requiresActive || session.revokedAt === null);
        });

        for (const session of matchingSessions) {
          if (values.revokedAt instanceof Date) {
            session.revokedAt = values.revokedAt;
          }
        }

        return Promise.resolve({ affected: matchingSessions.length });
      },
      getOne: () => {
        const session = getSession(conditions);

        return Promise.resolve(
          session === null ? null : Object.assign(session, { user: state.user }),
        );
      },
      innerJoinAndSelect: () => queryBuilder,
      set: (values: Readonly<Record<string, unknown>>) => {
        updateValues = values;
        return queryBuilder;
      },
      setLock: () => queryBuilder,
      update: () => {
        updateMode = true;
        return queryBuilder;
      },
      where: (condition: string, parameters?: Readonly<Record<string, unknown>>) => {
        if (condition.includes('session.token_hash') && parameters?.tokenHash !== undefined) {
          conditions.tokenHash = parameters.tokenHash;
        }
        if (
          (condition.includes('session.id') || condition.trimStart().startsWith('id')) &&
          parameters?.sessionId !== undefined
        ) {
          conditions.sessionId = parameters.sessionId;
        }
        if (condition.includes('user_id') && parameters?.userId !== undefined) {
          conditions.userId = parameters.userId;
        }
        return queryBuilder;
      },
    };

    return queryBuilder;
  };

  const createUserQueryBuilder = () => {
    const queryBuilder = {
      addSelect: () => queryBuilder,
      getOne: () => Promise.resolve(state.user),
      setLock: () => queryBuilder,
      where: () => queryBuilder,
    };

    return queryBuilder;
  };

  const sessionRepository = {
    create: (input: Omit<RefreshTokenSession, 'id' | 'createdAt' | 'updatedAt' | 'user'>) =>
      Object.assign(new RefreshTokenSession(), input, {
        id: String(++sessionSequence),
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    createQueryBuilder: createSessionQueryBuilder,
    save: (session: RefreshTokenSession) => {
      if (!state.sessions.includes(session)) {
        state.sessions.push(session);
      }
      return Promise.resolve(session);
    },
  };
  const userRepository = {
    createQueryBuilder: createUserQueryBuilder,
    update: (_criteria: Readonly<Record<string, unknown>>, values: Partial<User>) => {
      Object.assign(state.user, values);
      return Promise.resolve({ affected: 1 });
    },
  };
  const manager = {
    getRepository: <Entity extends ObjectLiteral>(target: EntityTarget<Entity>) => {
      if (target === RefreshTokenSession) {
        return sessionRepository as unknown as Repository<Entity>;
      }

      return userRepository as unknown as Repository<Entity>;
    },
  };
  const dataSource = {
    getRepository: manager.getRepository,
    manager,
    transaction: async <Result>(
      callback: (transactionManager: typeof manager) => Promise<Result>,
    ) => {
      const currentTransaction = transactionTail.then(() => callback(manager));
      transactionTail = currentTransaction.then(
        () => undefined,
        () => undefined,
      );
      return currentTransaction;
    },
  } as unknown as DataSource;
  const tokens = new TokenService(tokenConfig);
  const passwordHasher = {
    verify: (password: string, passwordHash: string) =>
      Promise.resolve(
        password === 'Secure Password 123!' && passwordHash === state.user.passwordHash,
      ),
  } as PasswordHasherService;

  return {
    service: new RefreshSessionService(dataSource, tokens, passwordHasher),
    state,
    tokens,
  };
}

describe('RefreshSessionService', () => {
  it('rotates a refresh token, stores only its hash, and rejects the old token', async () => {
    const { service, state, tokens } = createSessionService();
    const issued = await service.create('1');

    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0]?.tokenHash).toBe(tokens.hashRefreshToken(issued.refreshToken));
    expect(state.sessions[0]?.tokenHash).not.toContain(issued.refreshToken);

    const rotated = await service.rotate(issued.refreshToken);

    expect(rotated.refreshToken).not.toBe(issued.refreshToken);
    expect(rotated.session.id).not.toBe(issued.session.id);
    expect(state.sessions).toHaveLength(2);
    expect(state.sessions[0]?.revokedAt).toBeInstanceOf(Date);
    expect(state.sessions[1]?.revokedAt).toBeNull();
    await expect(service.rotate(issued.refreshToken)).rejects.toBeInstanceOf(
      RevokedRefreshTokenException,
    );
  });

  it.each([
    [
      'revoked',
      (session: RefreshTokenSession) => (session.revokedAt = new Date()),
      RevokedRefreshTokenException,
    ],
    [
      'expired',
      (session: RefreshTokenSession) => (session.expiresAt = new Date(Date.now() - 1)),
      ExpiredRefreshTokenException,
    ],
  ])(
    'rejects a %s refresh token without creating a replacement',
    async (_state, mutate, exception) => {
      const { service, state } = createSessionService();
      const issued = await service.create('1');
      const session = state.sessions[0];

      if (session === undefined) {
        throw new Error('Expected a stored refresh session');
      }

      mutate(session);

      await expect(service.rotate(issued.refreshToken)).rejects.toBeInstanceOf(exception);
      expect(state.sessions).toHaveLength(1);
    },
  );

  it('serializes concurrent refresh attempts so only one replacement remains active', async () => {
    const { service, state } = createSessionService();
    const issued = await service.create('1');

    const results = await Promise.allSettled([
      service.rotate(issued.refreshToken),
      service.rotate(issued.refreshToken),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(state.sessions.filter((session) => session.revokedAt === null)).toHaveLength(1);
  });

  it('revokes only the current session on logout and invalidates its access token', async () => {
    const { service } = createSessionService();
    const first = await service.create('1');
    const second = await service.create('1');

    await service.revokeCurrentSession({ userId: '1', sessionId: first.session.id });

    await expect(
      service.getAccessSession({ userId: '1', sessionId: first.session.id }),
    ).rejects.toBeInstanceOf(InvalidAccessTokenException);
    await expect(
      service.getAccessSession({ userId: '1', sessionId: second.session.id }),
    ).resolves.toMatchObject({ session: { id: second.session.id } });
  });

  it('replaces the password and revokes every active session after a password change', async () => {
    const { service, state } = createSessionService();
    const first = await service.create('1');
    const second = await service.create('1');
    const newPasswordHash = await new PasswordHasherService({ rounds: 4 }).hash(
      'New Password 456!',
    );

    await service.changePasswordAndRevokeSessions({
      userId: '1',
      sessionId: first.session.id,
      currentPassword: 'Secure Password 123!',
      newPassword: 'New Password 456!',
      newPasswordHash,
    });

    expect(state.user.passwordHash).toBe(newPasswordHash);
    expect(state.sessions.every((session) => session.revokedAt instanceof Date)).toBe(true);
    await expect(service.rotate(second.refreshToken)).rejects.toBeInstanceOf(
      RevokedRefreshTokenException,
    );
  });

  it('keeps the password and sessions active when the current password is invalid', async () => {
    const { service, state } = createSessionService();
    const first = await service.create('1');
    const second = await service.create('1');
    const previousHash = state.user.passwordHash;

    await expect(
      service.changePasswordAndRevokeSessions({
        userId: '1',
        sessionId: first.session.id,
        currentPassword: 'Wrong Password 123!',
        newPassword: 'New Password 456!',
        newPasswordHash: 'new-password-hash',
      }),
    ).rejects.toBeInstanceOf(InvalidCurrentPasswordException);

    expect(state.user.passwordHash).toBe(previousHash);
    expect(state.sessions.every((session) => session.revokedAt === null)).toBe(true);
    await expect(service.rotate(second.refreshToken)).resolves.toBeDefined();
  });

  it('keeps the password and sessions active when the new password reuses the current password', async () => {
    const { service, state } = createSessionService();
    const first = await service.create('1');
    const previousHash = state.user.passwordHash;

    await expect(
      service.changePasswordAndRevokeSessions({
        userId: '1',
        sessionId: first.session.id,
        currentPassword: 'Secure Password 123!',
        newPassword: 'Secure Password 123!',
        newPasswordHash: 'new-password-hash',
      }),
    ).rejects.toBeInstanceOf(PasswordReuseNotAllowedException);

    expect(state.user.passwordHash).toBe(previousHash);
    expect(state.sessions.every((session) => session.revokedAt === null)).toBe(true);
  });
});
