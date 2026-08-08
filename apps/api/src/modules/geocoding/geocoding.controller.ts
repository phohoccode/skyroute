import { Controller, Get, Query, UseGuards } from '@nestjs/common';

import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';

import { geocodingSearchQuerySchema, type GeocodingSearchQuery } from './geocoding.dto';
import { GeocodingService } from './geocoding.service';

@Controller('geocoding')
export class GeocodingController {
  public constructor(private readonly geocoding: GeocodingService) {}

  @Get('search')
  @SecurityRateLimit('GEOCODING_SEARCH')
  @UseGuards(SecurityRateLimitGuard)
  public search(
    @Query(new ZodValidationPipe(geocodingSearchQuerySchema)) query: GeocodingSearchQuery,
  ) {
    return this.geocoding.search(query);
  }
}
