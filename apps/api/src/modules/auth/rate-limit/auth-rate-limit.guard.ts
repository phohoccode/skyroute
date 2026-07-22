import { createHash } from 'node:crypto';

import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import type { HttpRequest, HttpResponse } from '@api/common/http/http.types';
import { authRateLimitConfig, type AuthRateLimitAction } from '@api/config/auth-rate-limit.config';

import { AUTH_RATE_LIMIT_ACTION } from './auth-rate-limit.decorator';
import { AuthRateLimitStore } from './auth-rate-limit.store';

type RateLimitRequest = HttpRequest &
  Readonly<{
    body?: Readonly<Record<string, unknown>>;
    connection?: Readonly<{ remoteAddress?: unknown }>;
    principal?: AuthenticatedPrincipal;
    socket?: Readonly<{ remoteAddress?: unknown }>;
  }>;

export function getConnectionAddress(request: RateLimitRequest): string {
  const address = request.socket?.remoteAddress ?? request.connection?.remoteAddress;

  return typeof address === 'string' && address.length > 0 ? address : 'unknown';
}

function getRetryAfterSeconds(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 1_000));
}

function hashKeyPart(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function getAuthRateLimitSubjects(
  action: AuthRateLimitAction,
  request: RateLimitRequest,
): readonly Readonly<{ kind: string; value: string }>[] {
  const subjects: Array<Readonly<{ kind: string; value: string }>> = [
    { kind: 'ip', value: getConnectionAddress(request) },
  ];
  if (action === 'LOGIN' || action === 'REGISTER') {
    const email = request.body?.email;
    subjects.push({
      kind: 'email',
      value: typeof email === 'string' ? email.trim().toLowerCase() : 'invalid-email',
    });
  } else if (action === 'REFRESH') {
    const refreshToken = request.body?.refreshToken;
    subjects.push({
      kind: 'refresh',
      value: typeof refreshToken === 'string' ? refreshToken : 'invalid-refresh-token',
    });
  } else {
    subjects.push({ kind: 'user', value: request.principal?.userId ?? 'unauthenticated' });
  }
  return subjects;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  public constructor(
    private readonly reflector: Reflector,
    @Inject(authRateLimitConfig.KEY)
    private readonly config: ConfigType<typeof authRateLimitConfig>,
    private readonly store: AuthRateLimitStore,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const action = this.reflector.getAllAndOverride<AuthRateLimitAction>(AUTH_RATE_LIMIT_ACTION, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (action === undefined) {
      return true;
    }

    const policy = this.config.policies[action];
    const request = context.switchToHttp().getRequest<RateLimitRequest>();
    const response = context.switchToHttp().getResponse<HttpResponse>();
    const keys = getAuthRateLimitSubjects(action, request).map(
      ({ kind, value }) => `${this.config.keyPrefix}:${action}:${kind}:${hashKeyPart(value)}`,
    );

    try {
      const counters = await Promise.all(keys.map((key) => this.store.consume(key, policy.ttlMs)));

      if (counters.every((counter) => counter.count <= policy.limit)) {
        return true;
      }

      const retryAfterSeconds = getRetryAfterSeconds(
        Math.max(...counters.map((counter) => counter.retryAfterMs)),
      );
      response.setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpException(
        {
          code: API_ERROR_CODES.AUTH_RATE_LIMITED,
          message: 'Too many requests. Please try again later.',
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Authentication rate limiting is temporarily unavailable',
      });
    }
  }
}
