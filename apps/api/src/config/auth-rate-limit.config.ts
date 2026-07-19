import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export type AuthRateLimitAction = 'CHANGE_PASSWORD' | 'LOGIN' | 'REFRESH' | 'REGISTER';

export type AuthRateLimitPolicy = Readonly<{
  limit: number;
  ttlMs: number;
}>;

export const authRateLimitConfig = registerAs('authRateLimit', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    keyPrefix: environment.AUTH_RATE_LIMIT_KEY_PREFIX,
    policies: {
      REGISTER: {
        limit: environment.AUTH_RATE_LIMIT_REGISTER_LIMIT,
        ttlMs: environment.AUTH_RATE_LIMIT_REGISTER_TTL_SECONDS * 1_000,
      },
      LOGIN: {
        limit: environment.AUTH_RATE_LIMIT_LOGIN_LIMIT,
        ttlMs: environment.AUTH_RATE_LIMIT_LOGIN_TTL_SECONDS * 1_000,
      },
      REFRESH: {
        limit: environment.AUTH_RATE_LIMIT_REFRESH_LIMIT,
        ttlMs: environment.AUTH_RATE_LIMIT_REFRESH_TTL_SECONDS * 1_000,
      },
      CHANGE_PASSWORD: {
        limit: environment.AUTH_RATE_LIMIT_CHANGE_PASSWORD_LIMIT,
        ttlMs: environment.AUTH_RATE_LIMIT_CHANGE_PASSWORD_TTL_SECONDS * 1_000,
      },
    } satisfies Readonly<Record<AuthRateLimitAction, AuthRateLimitPolicy>>,
  } as const;
});
