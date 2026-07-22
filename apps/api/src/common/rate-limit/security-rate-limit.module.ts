import { Module } from '@nestjs/common';

import { SecurityRateLimitGuard } from './security-rate-limit.guard';
import { SecurityRateLimitStore } from './security-rate-limit.store';

@Module({
  providers: [SecurityRateLimitGuard, SecurityRateLimitStore],
  exports: [SecurityRateLimitGuard, SecurityRateLimitStore],
})
export class SecurityRateLimitModule {}
