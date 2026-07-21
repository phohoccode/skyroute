import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '@api/modules/audit/audit.module';
import { RestrictedZonesModule } from '@api/modules/restricted-zones/restricted-zones.module';

import { AdminController } from './admin.controller';
import { AdminManagementController } from './admin-management.controller';
import { AdminManagementService } from './admin-management.service';
import { User } from '@api/modules/users/entities/user.entity';
import { RefreshTokenSession } from '@api/modules/auth/entities/refresh-token-session.entity';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { AdminRestrictedZonesController } from './admin-restricted-zones.controller';
import { AdminRestrictedZonesService } from './admin-restricted-zones.service';

@Module({
  imports: [
    AuditModule,
    RestrictedZonesModule,
    TypeOrmModule.forFeature([User, RefreshTokenSession, DroneModel]),
  ],
  controllers: [AdminController, AdminManagementController, AdminRestrictedZonesController],
  providers: [AdminManagementService, AdminRestrictedZonesService],
})
export class AdminModule {}
