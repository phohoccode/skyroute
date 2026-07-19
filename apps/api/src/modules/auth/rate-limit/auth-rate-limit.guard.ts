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

import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import type { HttpRequest, HttpResponse } from '@api/common/http/http.types';
import { authRateLimitConfig, type AuthRateLimitAction } from '@api/config/auth-rate-limit.config';

import { AUTH_RATE_LIMIT_ACTION } from './auth-rate-limit.decorator';
import { AuthRateLimitStore } from './auth-rate-limit.store';

type RateLimitRequest = HttpRequest &
  Readonly<{
    connection?: Readonly<{ remoteAddress?: unknown }>;
    socket?: Readonly<{ remoteAddress?: unknown }>;
  }>;

export function getConnectionAddress(request: RateLimitRequest): string {
  const address = request.socket?.remoteAddress ?? request.connection?.remoteAddress;

  return typeof address === 'string' && address.length > 0 ? address : 'unknown';
}

function getRetryAfterSeconds(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 1_000));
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
    const addressHash = createHash('sha256').update(getConnectionAddress(request)).digest('hex');
    const key = `${this.config.keyPrefix}:${action}:${addressHash}`;

    try {
      const counter = await this.store.consume(key, policy.ttlMs);

      if (counter.count <= policy.limit) {
        return true;
      }

      const retryAfterSeconds = getRetryAfterSeconds(counter.retryAfterMs);
      response.setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpException(
        {
          code: API_ERROR_CODES.TOO_MANY_REQUESTS,
          message: 'Too many requests. Please try again later.',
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
