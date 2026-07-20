import { describe, expect, it } from 'vitest';

import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';
import { RestrictedZoneAnalysisReadService } from '@api/modules/analyses/restricted-zone-analysis-read.service';
import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
  RiskFindingSeverity,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import type { RestrictedZone } from '@api/modules/restricted-zones/entities/restricted-zone.entity';
import {
  RestrictedZoneSeverity,
  RestrictedZoneType,
} from '@api/modules/restricted-zones/entities/restricted-zone.enums';
import { UserRole } from '@api/modules/users/entities/user.enums';

const ownerPrincipal = { role: UserRole.USER, sessionId: 'session-1', userId: 'owner' };
const otherPrincipal = { role: UserRole.USER, sessionId: 'session-2', userId: 'other-user' };

function chain<T>(result: T) {
  const builder = {
    addOrderBy: () => builder,
    addSelect: () => builder,
    andWhere: () => builder,
    createQueryBuilder: () => builder,
    getOne: () => Promise.resolve(result),
    getRawAndEntities: () => Promise.resolve(result),
    innerJoinAndSelect: () => builder,
    leftJoinAndSelect: () => builder,
    orderBy: () => builder,
    where: () => builder,
  };
  return builder;
}

function createDataSource(owned: boolean) {
  const zone = {
    description: 'Historical geometry',
    fetchedAt: new Date('2030-01-01T00:00:00.000Z'),
    id: '7',
    importedAt: new Date('2030-01-01T00:00:01.000Z'),
    name: 'Demo historical zone',
    severity: RestrictedZoneSeverity.CRITICAL,
    sourceIssuedAt: null,
    sourceName: 'SkyRoute Demo',
    sourceReference: 'DEMO_DATA:m6',
    sourceVersion: 2,
    sourceZoneId: 'demo-zone',
    validFrom: new Date('2029-01-01T00:00:00.000Z'),
    validUntil: null,
    zoneType: RestrictedZoneType.PROHIBITED,
  } as RestrictedZone;
  const finding = {
    code: 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED',
    distanceMeters: '0.000',
    findingKey: 'finding-key',
    id: '4',
    isBlocker: true,
    locationMetadata: {
      fromWaypointOrder: 0,
      fromWaypointType: 'HOME',
      segmentIndex: 0,
      toWaypointOrder: 1,
      toWaypointType: 'WAYPOINT',
    },
    recommendation: 'Reroute.',
    restrictedZone: zone,
    severity: RiskFindingSeverity.CRITICAL,
    sourceMetadata: {
      restrictedZone: {
        evaluatedAt: '2030-01-01T00:00:00.000Z',
        findingMetadataVersion: 'restricted-zone-mvp-v1',
        scheduledAt: '2030-02-01T00:00:00.000Z',
        sourceIssuedAt: null,
        sourceName: 'SkyRoute Demo',
        sourceReference: 'DEMO_DATA:m6',
        sourceVersion: 2,
        sourceZoneId: 'demo-zone',
        validFrom: '2029-01-01T00:00:00.000Z',
        validUntil: null,
        zoneId: '7',
        zoneName: 'Demo historical zone',
        zoneSeverity: 'CRITICAL',
        zoneType: 'PROHIBITED',
      },
    },
  } as RiskFinding;
  const analysis = owned
    ? ({
        id: '3',
        inputSnapshot: { route: { scheduledAt: '2030-02-01T00:00:00.000Z' } },
        status: FlightAnalysisStatus.COMPLETED,
      } as FlightAnalysis)
    : null;
  const results = {
    entities: [finding],
    raw: [
      {
        finding_location_geojson: '{"type":"Point","coordinates":[106.7,10.8]}',
        restricted_zone_geometry:
          '{"type":"MultiPolygon","coordinates":[[[[106,10],[107,10],[107,11],[106,10]]]]}',
        restricted_zone_srid: 4326,
      },
    ],
  };
  const dataSource = {
    getRepository(entity: unknown) {
      if (entity === FlightAnalysis) return { createQueryBuilder: () => chain(analysis) };
      if (entity === AnalysisProviderSnapshot) {
        return {
          find: () =>
            Promise.resolve([
              {
                freshnessStatus: ProviderFreshnessStatus.FRESH,
                providerType: AnalysisProviderType.RESTRICTED_ZONES,
              },
            ]),
        };
      }
      if (entity === RiskFinding) return { createQueryBuilder: () => chain(results) };
      throw new Error('Unexpected repository');
    },
  };
  return dataSource;
}

describe('RestrictedZoneAnalysisReadService', () => {
  it('returns only immutable linked geometry and safe finding context for the owning user', async () => {
    const service = new RestrictedZoneAnalysisReadService(createDataSource(true) as never);

    const response = await service.getOwned(ownerPrincipal, '3');

    expect(response.provider).toEqual({ freshness: 'FRESH', state: 'AVAILABLE' });
    expect(response.zones).toHaveLength(1);
    expect(response.zones[0]).toMatchObject({
      dataQuality: 'DEMO',
      id: 'SkyRoute Demo:demo-zone:2',
      source: { name: 'SkyRoute Demo', version: 2, zoneId: 'demo-zone' },
    });
    expect(response.zones[0]?.geometry.type).toBe('MultiPolygon');
    expect(JSON.stringify(response)).not.toContain('MULTIPOLYGON');
    expect(response.zones[0]?.findings[0]?.location).toEqual({ latitude: 10.8, longitude: 106.7 });
  });

  it('returns the same not-found response for an analysis owned by another user', async () => {
    const service = new RestrictedZoneAnalysisReadService(createDataSource(false) as never);

    await expect(service.getOwned(otherPrincipal, '3')).rejects.toBeInstanceOf(
      FlightPlanNotFoundException,
    );
  });
});
