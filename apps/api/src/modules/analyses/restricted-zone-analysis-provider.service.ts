import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';

import { restrictedZoneAnalysisConfig } from '@api/config/restricted-zone-analysis.config';
import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import type {
  ProviderCoverageMetadata,
  ProviderQualityMetadata,
  RiskFindingLocationMetadata,
  RiskFindingSourceMetadata,
} from '@api/modules/analyses/analysis-snapshot.contract';
import {
  AnalysisProviderType,
  ProviderFreshnessStatus,
  RiskFindingSeverity,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { SAFETY_FINDING_CODES } from '@api/modules/analyses/finding-code.catalog';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL } from '@api/modules/restricted-zones/restricted-zone-geometry';
import {
  RestrictedZoneEvaluation,
  RestrictedZoneSpatialQueryError,
  RestrictedZoneSpatialQueryService,
} from '@api/modules/restricted-zones/restricted-zone-spatial-query.service';
import {
  RestrictedZoneSeverity,
  RestrictedZoneType,
} from '@api/modules/restricted-zones/entities/restricted-zone.enums';

const FINDING_METADATA_VERSION = 'restricted-zone-mvp-v1';
const PROVIDER_DATA_VERSION = 'restricted-zone-mvp-v1';
const PROVIDER_NAME = 'RESTRICTED_ZONES';

type RestrictedZoneFinding = Readonly<{
  code:
    | typeof SAFETY_FINDING_CODES.RESTRICTED_ZONE_INTERSECTION_PROHIBITED
    | typeof SAFETY_FINDING_CODES.RESTRICTED_ZONE_INTERSECTION_WARNING
    | typeof SAFETY_FINDING_CODES.RESTRICTED_ZONE_PROXIMITY_WARNING;
  evaluation: RestrictedZoneEvaluation;
  isBlocker: boolean;
  recommendation: string;
  severity: RiskFindingSeverity;
}>;

export type RestrictedZoneAnalysisSummary = Readonly<{
  candidateCount: number;
  findingCount: number;
  intersectedCount: number;
  nearbyCount: number;
  providerSnapshotCount: number;
  zoneCountConsidered: number;
}>;

export class RestrictedZoneAnalysisError extends Error {
  public constructor(
    public readonly code:
      | 'RESTRICTED_ZONE_ANALYSIS_FAILED'
      | 'RESTRICTED_ZONE_DATA_UNAVAILABLE'
      | 'RESTRICTED_ZONE_DISTANCE_CALCULATION_FAILED'
      | 'RESTRICTED_ZONE_GEOMETRY_INVALID'
      | 'RESTRICTED_ZONE_SCHEDULED_TIME_REQUIRED',
    public readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = 'RestrictedZoneAnalysisError';
  }
}

function scheduledAtFromAnalysis(analysis: FlightAnalysis): Date {
  const value = analysis.inputSnapshot.route.scheduledAt;
  const scheduledAt = new Date(value);

  if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.toISOString() !== value) {
    throw new RestrictedZoneAnalysisError('RESTRICTED_ZONE_SCHEDULED_TIME_REQUIRED', false);
  }

  return scheduledAt;
}

function severityForZone(severity: RestrictedZoneSeverity): RiskFindingSeverity {
  const mapping: Readonly<Record<RestrictedZoneSeverity, RiskFindingSeverity>> = {
    [RestrictedZoneSeverity.CRITICAL]: RiskFindingSeverity.CRITICAL,
    [RestrictedZoneSeverity.INFO]: RiskFindingSeverity.INFO,
    [RestrictedZoneSeverity.WARNING]: RiskFindingSeverity.WARNING,
  };

  return mapping[severity];
}

function findingForEvaluation(evaluation: RestrictedZoneEvaluation): RestrictedZoneFinding | null {
  if (evaluation.kind === 'INTERSECTS') {
    if (evaluation.zone.zoneType === RestrictedZoneType.PROHIBITED) {
      return {
        code: SAFETY_FINDING_CODES.RESTRICTED_ZONE_INTERSECTION_PROHIBITED,
        evaluation,
        isBlocker: true,
        recommendation: 'Adjust the route or waypoints so this segment avoids the restricted zone.',
        severity: severityForZone(evaluation.zone.severity),
      };
    }

    return {
      code: SAFETY_FINDING_CODES.RESTRICTED_ZONE_INTERSECTION_WARNING,
      evaluation,
      isBlocker: false,
      recommendation:
        'Review the zone conditions or permissions and consider rerouting this segment.',
      severity: severityForZone(evaluation.zone.severity),
    };
  }

  if (evaluation.kind === 'NEAR' && evaluation.zone.zoneType === RestrictedZoneType.PROHIBITED) {
    return {
      code: SAFETY_FINDING_CODES.RESTRICTED_ZONE_PROXIMITY_WARNING,
      evaluation,
      isBlocker: false,
      recommendation: 'Increase the route clearance from the restricted-zone boundary.',
      severity: RiskFindingSeverity.WARNING,
    };
  }

  return null;
}

function messageForFinding(finding: RestrictedZoneFinding): string {
  switch (finding.code) {
    case SAFETY_FINDING_CODES.RESTRICTED_ZONE_INTERSECTION_PROHIBITED:
      return 'This route segment intersects a prohibited restricted zone.';
    case SAFETY_FINDING_CODES.RESTRICTED_ZONE_INTERSECTION_WARNING:
      return 'This route segment intersects an advisory restricted zone.';
    case SAFETY_FINDING_CODES.RESTRICTED_ZONE_PROXIMITY_WARNING:
      return 'This route segment is close to a prohibited restricted zone.';
  }
}

function findingKey(analysisId: string, finding: RestrictedZoneFinding): string {
  return sha256CanonicalJson({
    analysisId,
    code: finding.code,
    segmentIndex: finding.evaluation.segment.segmentIndex,
    sourceName: finding.evaluation.zone.sourceName,
    sourceVersion: finding.evaluation.zone.sourceVersion,
    sourceZoneId: finding.evaluation.zone.sourceZoneId,
  });
}

function sourceKey(sourceName: string, sourceVersion: number): string {
  return sha256CanonicalJson({ sourceName, sourceVersion });
}

function asDistance(value: number): string {
  if (!Number.isFinite(value) || value < 0) {
    throw new RestrictedZoneAnalysisError('RESTRICTED_ZONE_DISTANCE_CALCULATION_FAILED', false);
  }

  return value.toFixed(3);
}

function sourceQuality(sourceName: string, sourceReference: string | null): 'DEMO' | 'UNKNOWN' {
  return sourceName === 'SkyRoute Demo' || sourceReference?.startsWith('DEMO_DATA:') === true
    ? 'DEMO'
    : 'UNKNOWN';
}

function createSourceMetadata(
  finding: RestrictedZoneFinding,
  scheduledAt: Date,
  evaluatedAt: Date,
  thresholdMeters: number,
): RiskFindingSourceMetadata {
  const { zone } = finding.evaluation;

  return {
    dataVersion: PROVIDER_DATA_VERSION,
    providerName: PROVIDER_NAME,
    providerVersion: FINDING_METADATA_VERSION,
    restrictedZone: {
      evaluatedAt: evaluatedAt.toISOString(),
      findingMetadataVersion: FINDING_METADATA_VERSION,
      ...(zone.geometryHash === null ? {} : { geometryHash: zone.geometryHash }),
      scheduledAt: scheduledAt.toISOString(),
      sourceIssuedAt: zone.sourceIssuedAt?.toISOString() ?? null,
      sourceName: zone.sourceName,
      sourceReference: zone.sourceReference,
      sourceVersion: zone.sourceVersion,
      sourceZoneId: zone.sourceZoneId,
      validFrom: zone.validFrom.toISOString(),
      validUntil: zone.validUntil?.toISOString() ?? null,
      zoneId: zone.id,
      zoneName: zone.name,
      zoneSeverity: zone.severity,
      zoneType: zone.zoneType,
    },
    thresholdMeters,
  };
}

function createLocationMetadata(finding: RestrictedZoneFinding): RiskFindingLocationMetadata {
  const { evaluation } = finding;
  const { segment } = evaluation;

  return {
    fromWaypointOrder: segment.fromWaypointOrder,
    fromWaypointType: segment.fromWaypointType,
    intersectionGeometryType: evaluation.intersectionGeometryType,
    locationKind:
      evaluation.kind === 'INTERSECTS' ? 'INTERSECTION_FIRST_COORDINATE' : 'SEGMENT_MIDPOINT',
    segmentIndex: segment.segmentIndex,
    toWaypointOrder: segment.toWaypointOrder,
    toWaypointType: segment.toWaypointType,
  };
}

type SourceGroup = Readonly<{
  evaluations: readonly RestrictedZoneEvaluation[];
  sourceName: string;
  sourceVersion: number;
}>;

function groupBySourceVersion(
  evaluations: readonly RestrictedZoneEvaluation[],
): readonly SourceGroup[] {
  const groups = new Map<string, RestrictedZoneEvaluation[]>();

  for (const evaluation of evaluations) {
    const key = `${evaluation.zone.sourceName}\u0000${evaluation.zone.sourceVersion}`;
    const group = groups.get(key) ?? [];
    group.push(evaluation);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => ({
      evaluations: group,
      sourceName: group[0]?.zone.sourceName ?? '',
      sourceVersion: group[0]?.zone.sourceVersion ?? 0,
    }))
    .toSorted((left, right) => {
      const source = left.sourceName.localeCompare(right.sourceName);
      return source === 0 ? left.sourceVersion - right.sourceVersion : source;
    });
}

@Injectable()
export class RestrictedZoneAnalysisProviderService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly spatialQueries: RestrictedZoneSpatialQueryService,
    @Inject(restrictedZoneAnalysisConfig.KEY)
    private readonly config: ConfigType<typeof restrictedZoneAnalysisConfig>,
  ) {}

  /** Evaluates and persists the complete provider output atomically for one immutable analysis. */
  public async analyze(analysis: FlightAnalysis): Promise<RestrictedZoneAnalysisSummary> {
    const scheduledAt = scheduledAtFromAnalysis(analysis);

    try {
      return await this.dataSource.transaction((manager) =>
        this.analyzeWithManager(manager, analysis, scheduledAt),
      );
    } catch (error: unknown) {
      if (error instanceof RestrictedZoneAnalysisError) throw error;
      if (error instanceof RestrictedZoneSpatialQueryError) {
        throw new RestrictedZoneAnalysisError(error.code, false, { cause: error });
      }

      throw new RestrictedZoneAnalysisError('RESTRICTED_ZONE_ANALYSIS_FAILED', true, {
        cause: error,
      });
    }
  }

  private async analyzeWithManager(
    manager: EntityManager,
    analysis: FlightAnalysis,
    scheduledAt: Date,
  ): Promise<RestrictedZoneAnalysisSummary> {
    const existingSnapshots = await manager.getRepository(AnalysisProviderSnapshot).count({
      where: {
        flightAnalysisId: analysis.id,
        providerType: AnalysisProviderType.RESTRICTED_ZONES,
      },
    });
    if (existingSnapshots > 0) {
      const findings = await manager.getRepository(RiskFinding).count({
        where: { flightAnalysisId: analysis.id },
      });

      return {
        candidateCount: 0,
        findingCount: findings,
        intersectedCount: 0,
        nearbyCount: 0,
        providerSnapshotCount: existingSnapshots,
        zoneCountConsidered: 0,
      };
    }

    const segments = await manager.getRepository(AnalysisSegment).find({
      order: { segmentIndex: 'ASC' },
      where: { flightAnalysisId: analysis.id },
    });
    if (segments.length === 0) {
      throw new RestrictedZoneAnalysisError('RESTRICTED_ZONE_GEOMETRY_INVALID', false);
    }

    const evaluatedAt = new Date();
    const evaluations = await this.spatialQueries.evaluateSegments(
      manager,
      scheduledAt,
      segments,
      this.config.warningDistanceMeters,
    );
    const findings = evaluations.flatMap((evaluation) => {
      const finding = findingForEvaluation(evaluation);
      return finding === null ? [] : [finding];
    });

    await this.persistProviderSnapshots(
      manager,
      analysis.id,
      evaluations,
      scheduledAt,
      evaluatedAt,
    );
    for (const finding of findings) {
      await this.persistFinding(manager, analysis.id, finding, scheduledAt, evaluatedAt);
    }

    return {
      candidateCount: evaluations.length,
      findingCount: findings.length,
      intersectedCount: evaluations.filter((evaluation) => evaluation.kind === 'INTERSECTS').length,
      nearbyCount: evaluations.filter((evaluation) => evaluation.kind === 'NEAR').length,
      providerSnapshotCount: Math.max(groupBySourceVersion(evaluations).length, 1),
      zoneCountConsidered: new Set(evaluations.map((evaluation) => evaluation.zone.id)).size,
    };
  }

  private async persistProviderSnapshots(
    manager: EntityManager,
    analysisId: string,
    evaluations: readonly RestrictedZoneEvaluation[],
    scheduledAt: Date,
    evaluatedAt: Date,
  ): Promise<void> {
    const groups = groupBySourceVersion(evaluations);
    const snapshots =
      groups.length === 0
        ? [this.emptyProviderSnapshot(analysisId, scheduledAt, evaluatedAt)]
        : groups.map((group) =>
            this.sourceProviderSnapshot(analysisId, group, scheduledAt, evaluatedAt),
          );

    await manager.getRepository(AnalysisProviderSnapshot).save(snapshots);
  }

  private emptyProviderSnapshot(
    analysisId: string,
    scheduledAt: Date,
    evaluatedAt: Date,
  ): AnalysisProviderSnapshot {
    return this.providerSnapshot({
      analysisId,
      coverageMetadata: {
        candidateCount: 0,
        evaluatedAt: evaluatedAt.toISOString(),
        intersectedCount: 0,
        nearbyCount: 0,
        scheduledAt: scheduledAt.toISOString(),
        status: 'SUCCEEDED',
        validForScheduledAt: true,
        zoneCountConsidered: 0,
      },
      fetchedAt: null,
      qualityMetadata: { flags: ['NO_ACTIVE_ZONES'], sourceQuality: 'UNKNOWN' },
      sourceKey: sourceKey('none', 0),
      sourceVersion: 'none',
    });
  }

  private sourceProviderSnapshot(
    analysisId: string,
    group: SourceGroup,
    scheduledAt: Date,
    evaluatedAt: Date,
  ): AnalysisProviderSnapshot {
    const zones = [
      ...new Map(
        group.evaluations.map((evaluation) => [evaluation.zone.id, evaluation.zone]),
      ).values(),
    ];
    const latestFetchedAt = new Date(Math.max(...zones.map((zone) => zone.fetchedAt.getTime())));
    const latestImportedAt = new Date(Math.max(...zones.map((zone) => zone.importedAt.getTime())));
    const firstZone = zones[0];
    if (firstZone === undefined) {
      throw new RestrictedZoneAnalysisError('RESTRICTED_ZONE_DATA_UNAVAILABLE', false);
    }
    const quality = sourceQuality(firstZone.sourceName, firstZone.sourceReference);
    const coverageMetadata: ProviderCoverageMetadata = {
      candidateCount: group.evaluations.length,
      evaluatedAt: evaluatedAt.toISOString(),
      intersectedCount: group.evaluations.filter((evaluation) => evaluation.kind === 'INTERSECTS')
        .length,
      nearbyCount: group.evaluations.filter((evaluation) => evaluation.kind === 'NEAR').length,
      scheduledAt: scheduledAt.toISOString(),
      status: 'SUCCEEDED',
      validForScheduledAt: true,
      zoneCountConsidered: zones.length,
    };
    const qualityMetadata: ProviderQualityMetadata = {
      flags:
        quality === 'DEMO'
          ? ['DEMO_SOURCE', 'VALID_FOR_SCHEDULED_TIME']
          : ['VALID_FOR_SCHEDULED_TIME'],
      importedAt: latestImportedAt.toISOString(),
      sourceIssuedAt: firstZone.sourceIssuedAt?.toISOString() ?? null,
      sourceQuality: quality,
    };

    return this.providerSnapshot({
      analysisId,
      coverageMetadata,
      fetchedAt: latestFetchedAt,
      qualityMetadata,
      sourceKey: sourceKey(group.sourceName, group.sourceVersion),
      sourceVersion: String(group.sourceVersion),
    });
  }

  private providerSnapshot(
    input: Readonly<{
      analysisId: string;
      coverageMetadata: ProviderCoverageMetadata;
      fetchedAt: Date | null;
      qualityMetadata: ProviderQualityMetadata;
      sourceKey: string;
      sourceVersion: string;
    }>,
  ): AnalysisProviderSnapshot {
    return this.dataSource.getRepository(AnalysisProviderSnapshot).create({
      coverageMetadata: input.coverageMetadata,
      dataVersion: PROVIDER_DATA_VERSION,
      expiresAt: null,
      fetchedAt: input.fetchedAt,
      flightAnalysisId: input.analysisId,
      forecastAt: null,
      freshnessStatus: ProviderFreshnessStatus.UNKNOWN,
      providerName: PROVIDER_NAME,
      providerType: AnalysisProviderType.RESTRICTED_ZONES,
      providerVersion: FINDING_METADATA_VERSION,
      qualityMetadata: input.qualityMetadata,
      requestReferenceId: null,
      sourceKey: input.sourceKey,
      sourceVersion: input.sourceVersion,
      validAt: new Date(input.coverageMetadata.scheduledAt ?? ''),
    });
  }

  private async persistFinding(
    manager: EntityManager,
    analysisId: string,
    finding: RestrictedZoneFinding,
    scheduledAt: Date,
    evaluatedAt: Date,
  ): Promise<void> {
    const { evaluation } = finding;
    const pointWkt = `POINT(${evaluation.representativeLocation.longitude} ${evaluation.representativeLocation.latitude})`;
    const sourceMetadata = createSourceMetadata(
      finding,
      scheduledAt,
      evaluatedAt,
      this.config.warningDistanceMeters,
    );

    await manager.query(
      [
        'INSERT INTO `risk_findings` (',
        '`flight_analysis_id`, `analysis_segment_id`, `restricted_zone_id`, `code`, `finding_key`,',
        '`finding_metadata_version`, `severity`, `is_blocker`, `message`, `recommendation`,',
        '`distance_meters`, `source_metadata`, `location`, `location_metadata`',
        ') VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,',
        `${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, ?)`,
      ].join(' '),
      [
        analysisId,
        evaluation.segment.id,
        evaluation.zone.id,
        finding.code,
        findingKey(analysisId, finding),
        FINDING_METADATA_VERSION,
        finding.severity,
        finding.isBlocker,
        messageForFinding(finding),
        finding.recommendation,
        asDistance(evaluation.distanceMeters),
        JSON.stringify(sourceMetadata),
        pointWkt,
        JSON.stringify(createLocationMetadata(finding)),
      ],
    );
  }
}
