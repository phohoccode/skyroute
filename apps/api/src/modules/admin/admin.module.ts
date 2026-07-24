import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '@api/modules/audit/audit.module';
import { RestrictedZonesModule } from '@api/modules/restricted-zones/restricted-zones.module';
import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';

import { AdminController } from './admin.controller';
import { AdminManagementController } from './admin-management.controller';
import { AdminManagementService } from './admin-management.service';
import { User } from '@api/modules/users/entities/user.entity';
import { RefreshTokenSession } from '@api/modules/auth/entities/refresh-token-session.entity';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { AdminRestrictedZonesController } from './admin-restricted-zones.controller';
import { AdminRestrictedZonesService } from './admin-restricted-zones.service';
import { SafetyRulesModule } from '@api/modules/safety-rules/safety-rules.module';
import { AdminSafetyRulesController } from './admin-safety-rules.controller';
import { AdminSafetyRulesService } from './admin-safety-rules.service';
import { AnalysesModule } from '@api/modules/analyses/analyses.module';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { HealthModule } from '@api/modules/health/health.module';
import { AdminProviderStatusController } from './admin-provider-status.controller';
import { AdminProviderStatusService } from './admin-provider-status.service';
import { FlightLogsModule } from '@api/modules/flight-logs/flight-logs.module';
import { AdminOperationsController } from './admin-operations.controller';
import { AdminOperationsService } from './admin-operations.service';

@Module({
  imports: [
    AuditModule,
    SecurityRateLimitModule,
    RestrictedZonesModule,
    SafetyRulesModule,
    AnalysesModule,
    HealthModule,
    FlightLogsModule,
    TypeOrmModule.forFeature([User, RefreshTokenSession, DroneModel, AnalysisProviderSnapshot]),
  ],
  controllers: [
    AdminController,
    AdminManagementController,
    AdminRestrictedZonesController,
    AdminSafetyRulesController,
    AdminProviderStatusController,
    AdminOperationsController,
  ],
  providers: [
    AdminManagementService,
    AdminRestrictedZonesService,
    AdminSafetyRulesService,
    AdminProviderStatusService,
    AdminOperationsService,
  ],
})
export class AdminModule {}
