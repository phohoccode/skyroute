import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RestrictedZone } from './entities/restricted-zone.entity';
import { RestrictedZoneImportService } from './restricted-zone-import.service';
import { RestrictedZoneSpatialQueryService } from './restricted-zone-spatial-query.service';
import { RestrictedZoneGeometryValidator } from './restricted-zone-geometry-validator.service';

@Module({
  imports: [TypeOrmModule.forFeature([RestrictedZone])],
  providers: [
    RestrictedZoneGeometryValidator,
    RestrictedZoneImportService,
    RestrictedZoneSpatialQueryService,
  ],
  exports: [
    RestrictedZoneGeometryValidator,
    RestrictedZoneImportService,
    RestrictedZoneSpatialQueryService,
  ],
})
export class RestrictedZonesModule {}
