import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RestrictedZone } from './entities/restricted-zone.entity';
import { RestrictedZoneImportService } from './restricted-zone-import.service';
import { RestrictedZoneSpatialQueryService } from './restricted-zone-spatial-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([RestrictedZone])],
  providers: [RestrictedZoneImportService, RestrictedZoneSpatialQueryService],
  exports: [RestrictedZoneImportService, RestrictedZoneSpatialQueryService],
})
export class RestrictedZonesModule {}
