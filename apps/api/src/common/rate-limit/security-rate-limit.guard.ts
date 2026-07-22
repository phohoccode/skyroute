import { createHash } from 'node:crypto';

import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import type { HttpRequest, HttpResponse } from '@api/common/http/http.types';
import {
  securityRateLimitConfig,
  type SecurityRateLimitAction,
} from '@api/config/security-rate-limit.config';

import { SECURITY_RATE_LIMIT_ACTION } from './security-rate-limit.decorator';
import { SecurityRateLimitStore } from './security-rate-limit.store';

type SecurityRateLimitRequest = HttpRequest &
  Readonly<{
    params?: Readonly<Record<string, unknown>>;
    principal?: AuthenticatedPrincipal;
  }>;

function hashKeyPart(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function retryAfterSeconds(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 1_000));
}

@Injectable()
export class SecurityRateLimitGuard implements CanActivate {
  public constructor(
    private readonly reflector: Reflector,
    @Inject(securityRateLimitConfig.KEY)
    private readonly config: ConfigType<typeof securityRateLimitConfig>,
    private readonly store: SecurityRateLimitStore,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const action = this.reflector.getAllAndOverride<SecurityRateLimitAction>(
      SECURITY_RATE_LIMIT_ACTION,
      [context.getHandler(), context.getClass()],
    );
    if (action === undefined) return true;

    const request = context.switchToHttp().getRequest<SecurityRateLimitRequest>();
    const response = context.switchToHttp().getResponse<HttpResponse>();
    const principal = request.principal;
    if (principal === undefined) throw new UnauthorizedException();
    const policy = this.config.policies[action];
    const keys = [`${this.config.keyPrefix}:${action}:user:${hashKeyPart(principal.userId)}`];
    const resourceId = request.params?.id;
    if (typeof resourceId === 'string' && resourceId.length > 0) {
      keys.push(
        `${this.config.keyPrefix}:${action}:resource:${hashKeyPart(`${principal.userId}:${resourceId}`)}`,
      );
    }

    try {
      const counters = await Promise.all(keys.map((key) => this.store.consume(key, policy.ttlMs)));
      const exceeded = counters.find((counter) => counter.count > policy.limit);
      if (exceeded === undefined) return true;
      const seconds = retryAfterSeconds(
        Math.max(...counters.map((counter) => counter.retryAfterMs)),
      );
      response.setHeader('Retry-After', String(seconds));
      throw new HttpException(
        {
          code: API_ERROR_CODES[policy.errorCode],
          message: 'Too many requests. Please try again later.',
          retryAfterSeconds: seconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Security rate limiting is temporarily unavailable',
      });
    }
  }
}
