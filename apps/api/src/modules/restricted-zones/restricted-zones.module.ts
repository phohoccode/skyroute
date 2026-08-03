import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RestrictedZone } from './entities/restricted-zone.entity';
import { RestrictedZoneImportService } from './restricted-zone-import.service';
import { RestrictedZoneSpatialQueryService } from './restricted-zone-spatial-query.service';
import { RestrictedZoneGeometryValidator } from './restricted-zone-geometry-validator.service';
import { RestrictedZoneMapController } from './restricted-zone-map.controller';
import { RestrictedZoneMapService } from './restricted-zone-map.service';

@Module({
  imports: [TypeOrmModule.forFeature([RestrictedZone])],
  controllers: [RestrictedZoneMapController],
  providers: [
    RestrictedZoneGeometryValidator,
    RestrictedZoneImportService,
    RestrictedZoneMapService,
    RestrictedZoneSpatialQueryService,
  ],
  exports: [
    RestrictedZoneGeometryValidator,
    RestrictedZoneImportService,
    RestrictedZoneSpatialQueryService,
  ],
})
export class RestrictedZonesModule {}
