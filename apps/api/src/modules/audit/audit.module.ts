import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ObservabilityModule } from '@api/common/observability.module';

import { AuditLog } from './entities/audit-log.entity';
import { AuditLogService } from './audit-log.service';
import { AdminSensitiveActionGuard } from './admin-sensitive-action.guard';

@Module({
  imports: [ObservabilityModule, TypeOrmModule.forFeature([AuditLog])],
  providers: [
    AuditLogService,
    AdminSensitiveActionGuard,
    { provide: APP_GUARD, useExisting: AdminSensitiveActionGuard },
  ],
  exports: [AuditLogService],
})
export class AuditModule {}
