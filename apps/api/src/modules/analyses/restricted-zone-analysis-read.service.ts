import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';
import { RESTRICTED_ZONE_SRID } from '@api/modules/restricted-zones/restricted-zone-geometry';
import {
  toRestrictedZoneMultiPolygonGeoJson,
  toRestrictedZoneRepresentativeLocation,
  type RestrictedZoneMultiPolygonGeoJson,
  type RestrictedZoneRepresentativeLocation,
} from '@api/modules/restricted-zones/restricted-zone-geojson';
import { RestrictedZone } from '@api/modules/restricted-zones/entities/restricted-zone.entity';

import type {
  RiskFindingLocationMetadata,
  RiskFindingSourceMetadata,
} from './analysis-snapshot.contract';
import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from './entities/analysis.enums';
import { AnalysisProviderSnapshot } from './entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from './entities/flight-analysis.entity';
import { RiskFinding } from './entities/risk-finding.entity';

type ZoneFindingResponse = Readonly<{
  code: string;
  distanceMeters: number | null;
  isBlocker: boolean;
  key: string;
  location: RestrictedZoneRepresentativeLocation | null;
  recommendation: string | null;
  relationship: 'INTERSECTION' | 'PROXIMITY';
  segment: Readonly<{
    fromWaypointOrder: number;
    fromWaypointType: string;
    index: number;
    isReturnHome: boolean;
    toWaypointOrder: number;
    toWaypointType: string;
  }> | null;
  severity: string;
}>;

export type RestrictedZoneAnalysisResponse = Readonly<{
  analysisId: string;
  provider: Readonly<{
    freshness: ProviderFreshnessStatus | null;
    state: 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
  }>;
  scheduledAt: string;
  zones: readonly Readonly<{
    affectedSegmentIndexes: readonly number[];
    dataQuality: 'DEMO' | 'UNKNOWN';
    description: string | null;
    findings: readonly ZoneFindingResponse[];
    freshness: Readonly<{
      fetchedAt: string;
      importedAt: string;
      sourceIssuedAt: string | null;
    }>;
    geometry: RestrictedZoneMultiPolygonGeoJson;
    id: string;
    name: string;
    severity: string;
    source: Readonly<{
      name: string;
      reference: string | null;
      version: number;
      zoneId: string;
    }>;
    type: string;
    validity: Readonly<{ from: string; until: string | null }>;
  }>[];
}>;

type RawFindingGeometry = Readonly<{
  finding_location_geojson: unknown;
  restricted_zone_geometry: unknown;
  restricted_zone_srid: unknown;
}>;

function unavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException({
    code: API_ERROR_CODES.RESTRICTED_ZONE_RESULTS_UNAVAILABLE,
    message: 'Restricted-zone results are unavailable for this analysis. Run a new analysis.',
  });
}

function asDate(value: Date): string {
  return value.toISOString();
}

function zoneKey(sourceName: string, sourceZoneId: string, sourceVersion: number): string {
  return `${sourceName}:${sourceZoneId}:${sourceVersion}`;
}

function sourceMetadata(
  finding: RiskFinding,
): NonNullable<RiskFindingSourceMetadata['restrictedZone']> {
  const metadata = finding.sourceMetadata?.restrictedZone;
  if (metadata === undefined) throw unavailable();
  return metadata;
}

function numericDistance(value: string | null): number | null {
  if (value === null) return null;
  const distance = Number(value);
  if (!Number.isFinite(distance) || distance < 0) throw unavailable();
  return distance;
}

function relationshipFor(code: string): 'INTERSECTION' | 'PROXIMITY' {
  return code === 'RESTRICTED_ZONE_PROXIMITY_WARNING' ? 'PROXIMITY' : 'INTERSECTION';
}

function toSegment(metadata: RiskFindingLocationMetadata | null): ZoneFindingResponse['segment'] {
  if (
    metadata?.segmentIndex === undefined ||
    metadata.fromWaypointOrder === undefined ||
    metadata.fromWaypointType === undefined ||
    metadata.toWaypointOrder === undefined ||
    metadata.toWaypointType === undefined
  ) {
    return null;
  }

  return {
    fromWaypointOrder: metadata.fromWaypointOrder,
    fromWaypointType: metadata.fromWaypointType,
    index: metadata.segmentIndex,
    isReturnHome: metadata.toWaypointType === WaypointType.HOME,
    toWaypointOrder: metadata.toWaypointOrder,
    toWaypointType: metadata.toWaypointType,
  };
}

function sourceQuality(sourceName: string, sourceReference: string | null): 'DEMO' | 'UNKNOWN' {
  return sourceName === 'SkyRoute Demo' || sourceReference?.startsWith('DEMO_DATA:') === true
    ? 'DEMO'
    : 'UNKNOWN';
}

@Injectable()
export class RestrictedZoneAnalysisReadService {
  public constructor(private readonly dataSource: DataSource) {}

  public async getOwned(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<RestrictedZoneAnalysisResponse> {
    const analysis = await this.analysisRepository()
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .getOne();
    if (analysis === null) throw new FlightPlanNotFoundException();

    const snapshots = await this.dataSource.getRepository(AnalysisProviderSnapshot).find({
      where: {
        flightAnalysisId: analysis.id,
        providerType: AnalysisProviderType.RESTRICTED_ZONES,
      },
    });
    const provider = this.providerState(analysis.status, snapshots);
    const { entities, raw } = await this.findings(analysis.id);
    const zones = this.toZones(entities, raw);

    return {
      analysisId: analysis.id,
      provider,
      scheduledAt: analysis.inputSnapshot.route.scheduledAt,
      zones,
    };
  }

  private analysisRepository() {
    return this.dataSource.getRepository(FlightAnalysis);
  }

  private async findings(
    analysisId: string,
  ): Promise<Readonly<{ entities: readonly RiskFinding[]; raw: readonly RawFindingGeometry[] }>> {
    const result = await this.dataSource
      .getRepository(RiskFinding)
      .createQueryBuilder('finding')
      .innerJoinAndSelect('finding.restrictedZone', 'restrictedZone')
      .leftJoinAndSelect('finding.analysisSegment', 'segment')
      .addSelect('ST_AsGeoJSON(restrictedZone.geometry)', 'restricted_zone_geometry')
      .addSelect('ST_SRID(restrictedZone.geometry)', 'restricted_zone_srid')
      .addSelect('ST_AsGeoJSON(finding.location)', 'finding_location_geojson')
      .where('finding.flight_analysis_id = :analysisId', { analysisId })
      .andWhere('finding.restricted_zone_id IS NOT NULL')
      .orderBy('segment.segmentIndex', 'ASC')
      .addOrderBy('finding.id', 'ASC')
      .getRawAndEntities();

    return { entities: result.entities, raw: result.raw as readonly RawFindingGeometry[] };
  }

  private providerState(
    status: FlightAnalysisStatus,
    snapshots: readonly AnalysisProviderSnapshot[],
  ): RestrictedZoneAnalysisResponse['provider'] {
    const snapshot = snapshots[0];
    if (snapshot !== undefined) {
      return { freshness: snapshot.freshnessStatus, state: 'AVAILABLE' };
    }
    return {
      freshness: null,
      state: status === FlightAnalysisStatus.FAILED ? 'UNAVAILABLE' : 'NOT_RUN',
    };
  }

  private toZones(
    findings: readonly RiskFinding[],
    raw: readonly RawFindingGeometry[],
  ): RestrictedZoneAnalysisResponse['zones'] {
    if (findings.length !== raw.length) throw unavailable();
    const grouped = new Map<
      string,
      {
        findings: ZoneFindingResponse[];
        geometry: RestrictedZoneMultiPolygonGeoJson;
        zone: RestrictedZone;
      }
    >();

    findings.forEach((finding, index) => {
      const zone = finding.restrictedZone;
      const rawFinding = raw[index];
      if (zone === null || zone === undefined || rawFinding === undefined) throw unavailable();
      if (Number(rawFinding.restricted_zone_srid) !== RESTRICTED_ZONE_SRID) throw unavailable();

      const metadata = sourceMetadata(finding);
      if (
        metadata.zoneId !== zone.id ||
        metadata.sourceName !== zone.sourceName ||
        metadata.sourceZoneId !== zone.sourceZoneId ||
        metadata.sourceVersion !== zone.sourceVersion ||
        (metadata.geometryHash !== undefined && metadata.geometryHash !== zone.geometryHash)
      ) {
        throw unavailable();
      }

      const key = zoneKey(zone.sourceName, zone.sourceZoneId, zone.sourceVersion);
      const group = grouped.get(key) ?? {
        findings: [],
        geometry: toRestrictedZoneMultiPolygonGeoJson(rawFinding.restricted_zone_geometry),
        zone,
      };
      group.findings.push({
        code: finding.code,
        distanceMeters: numericDistance(finding.distanceMeters),
        isBlocker: finding.isBlocker,
        key: finding.findingKey ?? `${key}:${finding.id}`,
        location: toRestrictedZoneRepresentativeLocation(rawFinding.finding_location_geojson),
        recommendation: finding.recommendation,
        relationship: relationshipFor(finding.code),
        segment: toSegment(finding.locationMetadata),
        severity: finding.severity,
      });
      grouped.set(key, group);
    });

    return [...grouped.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([id, group]) => ({
        affectedSegmentIndexes: group.findings
          .flatMap((finding) => (finding.segment === null ? [] : [finding.segment.index]))
          .filter((value, index, values) => values.indexOf(value) === index)
          .sort((left, right) => left - right),
        dataQuality: sourceQuality(group.zone.sourceName, group.zone.sourceReference),
        description: group.zone.description,
        findings: group.findings,
        freshness: {
          fetchedAt: asDate(group.zone.fetchedAt),
          importedAt: asDate(group.zone.importedAt),
          sourceIssuedAt:
            group.zone.sourceIssuedAt === null ? null : asDate(group.zone.sourceIssuedAt),
        },
        geometry: group.geometry,
        id,
        name: group.zone.name,
        severity: group.zone.severity,
        source: {
          name: group.zone.sourceName,
          reference: group.zone.sourceReference,
          version: group.zone.sourceVersion,
          zoneId: group.zone.sourceZoneId,
        },
        type: group.zone.zoneType,
        validity: {
          from: asDate(group.zone.validFrom),
          until: group.zone.validUntil === null ? null : asDate(group.zone.validUntil),
        },
      }));
  }
}
