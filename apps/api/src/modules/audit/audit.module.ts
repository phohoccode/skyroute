import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ObservabilityModule } from '@api/common/observability.module';

import { AuditLog } from './entities/audit-log.entity';
import { AuditLogService } from './audit-log.service';
import { AuditReadController } from './audit-read.controller';
import { AuditReadService } from './audit-read.service';
import { AdminSensitiveActionGuard } from './admin-sensitive-action.guard';

@Module({
  controllers: [AuditReadController],
  imports: [ObservabilityModule, TypeOrmModule.forFeature([AuditLog])],
  providers: [
    AuditLogService,
    AuditReadService,
    AdminSensitiveActionGuard,
    { provide: APP_GUARD, useExisting: AdminSensitiveActionGuard },
  ],
  exports: [AuditLogService],
})
export class AuditModule {}
