import { Module } from '@nestjs/common';

import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';

import {
  GEOCODING_FETCH,
  MapTilerGeocodingProvider,
  defaultGeocodingFetch,
} from './maptiler-geocoding.provider';
import { GEOCODING_PROVIDER } from './geocoding.contract';
import { GeocodingController } from './geocoding.controller';
import { GeocodingService } from './geocoding.service';

@Module({
  imports: [SecurityRateLimitModule],
  controllers: [GeocodingController],
  exports: [GeocodingService],
  providers: [
    GeocodingService,
    MapTilerGeocodingProvider,
    { provide: GEOCODING_FETCH, useValue: defaultGeocodingFetch },
    { provide: GEOCODING_PROVIDER, useExisting: MapTilerGeocodingProvider },
  ],
})
export class GeocodingModule {}
