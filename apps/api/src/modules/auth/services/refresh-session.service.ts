import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import {
  ExpiredRefreshTokenException,
  InvalidAccessTokenException,
  InvalidCurrentPasswordException,
  InvalidRefreshTokenException,
  PasswordReuseNotAllowedException,
  RevokedRefreshTokenException,
  assertUserCanAuthenticate,
} from '../auth.exceptions';
import { RefreshTokenSession } from '../entities/refresh-token-session.entity';
import { PasswordHasherService } from './password-hasher.service';
import { TokenService, type AccessTokenClaims } from './token.service';
import type { User } from '../../users/entities/user.entity';
import { User as UserEntity } from '../../users/entities/user.entity';

export type IssuedRefreshSession = Readonly<{
  refreshToken: string;
  session: RefreshTokenSession;
}>;

export type RotatedRefreshSession = IssuedRefreshSession &
  Readonly<{
    user: User;
  }>;

export type ActiveAccessSession = Readonly<{
  session: RefreshTokenSession;
  user: User;
}>;

type AccessSessionClaims = Pick<AccessTokenClaims, 'sessionId' | 'userId'>;

type ChangePasswordInput = Readonly<{
  currentPassword: string;
  newPassword: string;
  newPasswordHash: string;
  userId: string;
  sessionId: string;
}>;

@Injectable()
export class RefreshSessionService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly tokens: TokenService,
    private readonly passwordHasher: PasswordHasherService,
  ) {}

  public async create(userId: string): Promise<IssuedRefreshSession> {
    return this.dataSource.transaction(async (manager) => this.createSession(manager, userId));
  }

  public async rotate(refreshToken: string): Promise<RotatedRefreshSession> {
    const tokenHash = this.tokens.hashRefreshToken(refreshToken);

    return this.dataSource.transaction(async (manager) => {
      const session = await manager
        .getRepository(RefreshTokenSession)
        .createQueryBuilder('session')
        .addSelect('session.tokenHash')
        .innerJoinAndSelect('session.user', 'user')
        .where('session.token_hash = :tokenHash', { tokenHash })
        .setLock('pessimistic_write')
        .getOne();

      if (session === null) {
        throw new InvalidRefreshTokenException();
      }

      const now = new Date();

      if (session.revokedAt !== null) {
        throw new RevokedRefreshTokenException();
      }

      if (session.expiresAt.getTime() <= now.getTime()) {
        throw new ExpiredRefreshTokenException();
      }

      assertUserCanAuthenticate(session.user.status);

      session.revokedAt = now;
      await manager.getRepository(RefreshTokenSession).save(session);
      const replacement = await this.createSession(manager, session.userId, now);

      return {
        ...replacement,
        user: session.user,
      };
    });
  }

  public async revokeCurrentSession(claims: AccessSessionClaims): Promise<void> {
    const session = await this.findAccessSession(claims, false);

    await this.dataSource
      .getRepository(RefreshTokenSession)
      .createQueryBuilder()
      .update(RefreshTokenSession)
      .set({ revokedAt: new Date() })
      .where('id = :sessionId', { sessionId: session.id })
      .andWhere('user_id = :userId', { userId: claims.userId })
      .andWhere('revoked_at IS NULL')
      .execute();
  }

  public async getActiveAccessSession(claims: AccessTokenClaims): Promise<ActiveAccessSession> {
    return this.getAccessSession(claims);
  }

  public async getAccessSession(
    claims: AccessSessionClaims,
    requireActive = true,
  ): Promise<ActiveAccessSession> {
    const session = await this.findAccessSession(claims, requireActive);

    assertUserCanAuthenticate(session.user.status);

    return { session, user: session.user };
  }

  public async changePasswordAndRevokeSessions(input: ChangePasswordInput): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.findAccessSession(
        { userId: input.userId, sessionId: input.sessionId },
        true,
        manager,
        true,
      );
      assertUserCanAuthenticate(session.user.status);
      const user = await manager
        .getRepository(UserEntity)
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :userId', { userId: input.userId })
        .setLock('pessimistic_write')
        .getOne();

      if (user === null) {
        throw new InvalidAccessTokenException();
      }

      assertUserCanAuthenticate(user.status);

      if (!(await this.passwordHasher.verify(input.currentPassword, user.passwordHash))) {
        throw new InvalidCurrentPasswordException();
      }

      if (await this.passwordHasher.verify(input.newPassword, user.passwordHash)) {
        throw new PasswordReuseNotAllowedException();
      }

      await manager
        .getRepository(UserEntity)
        .update({ id: user.id }, { passwordHash: input.newPasswordHash });
      await manager
        .getRepository(RefreshTokenSession)
        .createQueryBuilder()
        .update(RefreshTokenSession)
        .set({ revokedAt: new Date() })
        .where('user_id = :userId', { userId: user.id })
        .andWhere('revoked_at IS NULL')
        .execute();
    });
  }

  private async findAccessSession(
    claims: AccessSessionClaims,
    requireActive: boolean,
    manager: EntityManager = this.dataSource.manager,
    lock = false,
  ): Promise<RefreshTokenSession> {
    const query = manager
      .getRepository(RefreshTokenSession)
      .createQueryBuilder('session')
      .innerJoinAndSelect('session.user', 'user')
      .where('session.id = :sessionId', { sessionId: claims.sessionId })
      .andWhere('session.user_id = :userId', { userId: claims.userId });

    if (lock) {
      query.setLock('pessimistic_write');
    }

    const session = await query.getOne();

    if (session === null || session.expiresAt.getTime() <= Date.now()) {
      throw new InvalidAccessTokenException();
    }

    if (requireActive && session.revokedAt !== null) {
      throw new InvalidAccessTokenException();
    }

    return session;
  }

  private async createSession(
    manager: EntityManager,
    userId: string,
    now = new Date(),
  ): Promise<IssuedRefreshSession> {
    const token = this.tokens.createRefreshToken();
    const session = manager.getRepository(RefreshTokenSession).create({
      userId,
      tokenHash: token.tokenHash,
      expiresAt: this.tokens.getRefreshExpiry(now),
      revokedAt: null,
      deviceMetadata: null,
    });

    return {
      session: await manager.getRepository(RefreshTokenSession).save(session),
      refreshToken: token.refreshToken,
    };
  }
}
