import { createHash } from 'node:crypto';

import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

import type { RestrictedZoneMapQuery } from './restricted-zone-map.dto';
import {
  RestrictedZoneSpatialQueryError,
  RestrictedZoneSpatialQueryService,
} from './restricted-zone-spatial-query.service';

@Injectable()
export class RestrictedZoneMapService {
  private readonly logger = new Logger(RestrictedZoneMapService.name);

  public constructor(
    private readonly dataSource: DataSource,
    private readonly spatial: RestrictedZoneSpatialQueryService,
  ) {}

  public async list(query: RestrictedZoneMapQuery) {
    const startedAt = Date.now();
    const effectiveAt = new Date(query.effectiveAt);
    try {
      const zones = await this.spatial.findMapZones(this.dataSource.manager, effectiveAt, query);
      const dataVersion = createHash('sha256')
        .update(
          zones.map((zone) => `${zone.id}:${zone.source.version}:${zone.rowVersion}`).join('|'),
        )
        .digest('hex');
      this.logger.log({
        bbox: [query.west, query.south, query.east, query.north],
        dataVersion,
        durationMs: Date.now() - startedAt,
        effectiveAt: effectiveAt.toISOString(),
        message: 'Restricted zone map query completed',
        zoneCount: zones.length,
      });
      return {
        dataVersion,
        effectiveAt: effectiveAt.toISOString(),
        generatedAt: new Date().toISOString(),
        zones,
      };
    } catch (error: unknown) {
      if (!(error instanceof RestrictedZoneSpatialQueryError)) throw error;
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.RESTRICTED_ZONE_MAP_UNAVAILABLE,
        message: 'Restricted-zone map data is temporarily unavailable.',
      });
    }
  }
}
