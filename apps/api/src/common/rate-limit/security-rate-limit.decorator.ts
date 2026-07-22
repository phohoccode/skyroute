import { SetMetadata } from '@nestjs/common';

import type { SecurityRateLimitAction } from '@api/config/security-rate-limit.config';

export const SECURITY_RATE_LIMIT_ACTION = 'skyroute:security-rate-limit-action';

export const SecurityRateLimit = (action: SecurityRateLimitAction): MethodDecorator =>
  SetMetadata(SECURITY_RATE_LIMIT_ACTION, action);
