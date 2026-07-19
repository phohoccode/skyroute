import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AuthModule } from '@api/modules/auth/auth.module';

import { AccessTokenAuthGuard } from './access-token-auth.guard';
import { OwnershipPolicyService } from '../policies/ownership-policy.service';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [AuthModule],
  providers: [
    AccessTokenAuthGuard,
    RolesGuard,
    OwnershipPolicyService,
    {
      provide: APP_GUARD,
      useExisting: AccessTokenAuthGuard,
    },
    {
      provide: APP_GUARD,
      useExisting: RolesGuard,
    },
  ],
  exports: [AccessTokenAuthGuard, RolesGuard, OwnershipPolicyService],
})
export class AuthorizationModule {}
