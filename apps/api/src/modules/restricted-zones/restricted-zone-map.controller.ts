import { Controller, Get, Query } from '@nestjs/common';

import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';

import {
  restrictedZoneMapQuerySchema,
  type RestrictedZoneMapQuery,
} from './restricted-zone-map.dto';
import { RestrictedZoneMapService } from './restricted-zone-map.service';

@Controller('restricted-zones')
export class RestrictedZoneMapController {
  public constructor(private readonly zones: RestrictedZoneMapService) {}

  @Get('map')
  public list(
    @Query(new ZodValidationPipe(restrictedZoneMapQuerySchema)) query: RestrictedZoneMapQuery,
  ) {
    return this.zones.list(query);
  }
}
