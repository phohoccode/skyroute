import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { sign, verify } from 'jsonwebtoken';

import { jwtConfig } from '@api/config/jwt.config';
import type { User } from '@api/modules/users/entities/user.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

import { InvalidAccessTokenException } from '../auth.exceptions';

export type IssuedAccessToken = Readonly<{
  accessToken: string;
  expiresIn: number;
}>;

export type GeneratedRefreshToken = Readonly<{
  refreshToken: string;
  tokenHash: string;
}>;

export type AccessTokenClaims = Readonly<{
  role: UserRole;
  sessionId: string;
  userId: string;
}>;

@Injectable()
export class TokenService {
  public constructor(
    @Inject(jwtConfig.KEY)
    private readonly config: ConfigType<typeof jwtConfig>,
  ) {}

  public issueAccessToken(user: User, sessionId: string): IssuedAccessToken {
    return {
      accessToken: sign({ role: user.role, sid: sessionId }, this.config.accessSecret, {
        algorithm: 'HS256',
        subject: user.id,
        expiresIn: this.config.accessTtlSeconds,
      }),
      expiresIn: this.config.accessTtlSeconds,
    };
  }

  public createRefreshToken(): GeneratedRefreshToken {
    const refreshToken = randomBytes(48).toString('base64url');

    return {
      refreshToken,
      tokenHash: this.hashRefreshToken(refreshToken),
    };
  }

  public verifyAccessToken(authorization: unknown): AccessTokenClaims {
    if (typeof authorization !== 'string') {
      throw new InvalidAccessTokenException();
    }

    const [scheme, token, ...remaining] = authorization.trim().split(/\s+/);

    if (scheme !== 'Bearer' || token === undefined || remaining.length > 0) {
      throw new InvalidAccessTokenException();
    }

    try {
      const payload = verify(token, this.config.accessSecret, { algorithms: ['HS256'] });

      if (
        typeof payload === 'string' ||
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0 ||
        typeof payload.sid !== 'string' ||
        payload.sid.length === 0 ||
        !Object.values(UserRole).includes(payload.role as UserRole)
      ) {
        throw new InvalidAccessTokenException();
      }

      return {
        userId: payload.sub,
        sessionId: payload.sid,
        role: payload.role as UserRole,
      };
    } catch (error) {
      if (error instanceof InvalidAccessTokenException) {
        throw error;
      }

      throw new InvalidAccessTokenException();
    }
  }

  public hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  public getRefreshExpiry(now = new Date()): Date {
    return new Date(now.getTime() + this.config.refreshTtlSeconds * 1_000);
  }
}
