import { SetMetadata } from '@nestjs/common';

import type { AuthRateLimitAction } from '@api/config/auth-rate-limit.config';

export const AUTH_RATE_LIMIT_ACTION = 'auth-rate-limit-action';

export function AuthRateLimit(action: AuthRateLimitAction): MethodDecorator {
  return SetMetadata(AUTH_RATE_LIMIT_ACTION, action);
}
