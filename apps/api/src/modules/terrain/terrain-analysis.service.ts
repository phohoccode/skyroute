import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';

import { terrainConfig } from '@api/config/terrain.config';
import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import type {
  ProviderCoverageMetadata,
  ProviderQualityMetadata,
  RiskFindingLocationMetadata,
  RiskFindingSourceMetadata,
} from '@api/modules/analyses/analysis-snapshot.contract';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AnalysisProviderType,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';

import { TerrainElevationCollectionService } from './terrain-elevation-collection.service';
import {
  evaluateTerrain,
  TERRAIN_CLEARANCE_CALCULATION_VERSION,
  type TerrainEvaluatedSample,
  type TerrainEvaluationFinding,
  type TerrainEvaluationResult,
} from './terrain-evaluation';

const TERRAIN_DATA_VERSION = 'terrain-normalized-mvp-v1';

export type TerrainAnalysisSummary = Readonly<{
  coverageRatio: number;
  findingCount: number;
  sampleCount: number;
  status: 'FAILED' | 'PARTIAL' | 'SUCCEEDED';
}>;

function decimal(value: number | null): string | null {
  return value === null ? null : value.toFixed(3);
}

function date(value: string): Date | null {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function pointWkt(sample: TerrainEvaluatedSample): string {
  return `POINT(${sample.sample.longitude} ${sample.sample.latitude})`;
}

function locationMetadata(sample: TerrainEvaluatedSample): RiskFindingLocationMetadata {
  return {
    locationKind: 'SEGMENT_MIDPOINT',
    segmentIndex: sample.sample.segmentIndex,
  };
}

function sourceMetadata(
  sample: TerrainEvaluatedSample | null,
  finding: TerrainEvaluationFinding,
): RiskFindingSourceMetadata {
  return {
    providerName: sample?.source.provider,
    providerVersion: sample?.source.providerVersion,
    thresholdMeters: finding.threshold ?? undefined,
    terrain: {
      calculationVersion: TERRAIN_CLEARANCE_CALCULATION_VERSION,
      horizontalResolutionMeters: sample?.source.horizontalResolutionMeters ?? null,
      sampleKey: sample?.sample.sampleKey,
      sourceDataset: sample?.source.sourceDataset ?? null,
      verticalDatum: sample?.source.verticalDatum ?? 'UNKNOWN',
    },
  };
}

@Injectable()
export class TerrainAnalysisService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly collection: TerrainElevationCollectionService,
    @Inject(terrainConfig.KEY) private readonly config: ConfigType<typeof terrainConfig>,
  ) {}

  public async analyze(analysis: FlightAnalysis): Promise<TerrainAnalysisSummary> {
    const existing = await this.dataSource.getRepository(AnalysisProviderSnapshot).findOne({
      where: { flightAnalysisId: analysis.id, providerType: AnalysisProviderType.TERRAIN },
    });
    if (existing !== null) {
      const coverage = existing.coverageMetadata;
      return {
        coverageRatio: coverage?.usableSampleRatio ?? 0,
        findingCount: await this.dataSource.getRepository(RiskFinding).count({
          where: {
            flightAnalysisId: analysis.id,
            findingMetadataVersion: TERRAIN_CLEARANCE_CALCULATION_VERSION,
          },
        }),
        sampleCount: coverage?.sampleCount ?? 0,
        status: coverage?.status ?? 'FAILED',
      };
    }
    const collection = await this.collection.collect(analysis);
    const evaluation = evaluateTerrain({
      collection,
      config: this.config,
      segments: analysis.inputSnapshot.calculation.segments,
    });
    await this.dataSource.transaction(async (manager) => {
      await this.persist(manager, analysis, evaluation, collection);
    });
    return {
      coverageRatio: evaluation.summary.coverageRatio,
      findingCount: evaluation.findings.length,
      sampleCount: evaluation.samples.length,
      status: evaluation.summary.status,
    };
  }

  private async persist(
    manager: EntityManager,
    analysis: FlightAnalysis,
    evaluation: TerrainEvaluationResult,
    collection: Awaited<ReturnType<TerrainElevationCollectionService['collect']>>,
  ): Promise<void> {
    const segmentRows = await manager.getRepository(AnalysisSegment).find({
      where: { flightAnalysisId: analysis.id },
    });
    const segments = new Map(segmentRows.map((segment) => [segment.segmentIndex, segment]));
    for (const sample of evaluation.samples) {
      await manager.query(
        `INSERT INTO \`analysis_terrain_samples\` (
          \`flight_analysis_id\`, \`sample_key\`, \`segment_index\`, \`segment_type\`, \`occurrence_type\`,
          \`latitude\`, \`longitude\`, \`location\`, \`cumulative_distance_meters\`, \`distance_along_segment_meters\`,
          \`terrain_elevation_meters\`, \`planned_altitude_meters\`, \`clearance_meters\`, \`status\`, \`provider_name\`,
          \`provider_version\`, \`vertical_datum\`, \`horizontal_resolution_meters\`, \`source_metadata\`, \`fetched_at\`
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ST_SRID(ST_GeomFromText(?), 4326), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          analysis.id,
          sample.sample.sampleKey,
          sample.sample.segmentIndex,
          sample.sample.segmentType,
          sample.sample.occurrenceType,
          sample.sample.latitude.toFixed(7),
          sample.sample.longitude.toFixed(7),
          pointWkt(sample),
          sample.sample.cumulativeDistanceMeters.toFixed(3),
          sample.sample.distanceAlongSegmentMeters.toFixed(3),
          decimal(sample.elevationMeters),
          decimal(sample.plannedAltitudeMeters),
          decimal(sample.clearanceMeters),
          sample.source.status,
          sample.source.provider,
          sample.source.providerVersion,
          sample.source.verticalDatum,
          decimal(sample.source.horizontalResolutionMeters),
          JSON.stringify({
            calculationVersion: TERRAIN_CLEARANCE_CALCULATION_VERSION,
            sourceDataset: sample.source.sourceDataset,
            strategyVersion: sample.sample.strategyVersion,
          }),
          date(sample.source.fetchedAt),
        ],
      );
    }
    const provider = manager.getRepository(AnalysisProviderSnapshot).create({
      coverageMetadata: this.coverageMetadata(evaluation),
      dataVersion: TERRAIN_DATA_VERSION,
      expiresAt: null,
      fetchedAt: this.earliestFetch(evaluation),
      flightAnalysisId: analysis.id,
      forecastAt: null,
      freshnessStatus: ProviderFreshnessStatus.FRESH,
      providerName: evaluation.samples[0]?.source.provider ?? 'OPEN_METEO',
      providerType: AnalysisProviderType.TERRAIN,
      providerVersion: evaluation.samples[0]?.source.providerVersion ?? null,
      qualityMetadata: this.qualityMetadata(evaluation, collection),
      requestReferenceId: null,
      sourceKey: sha256CanonicalJson({
        analysisId: analysis.id,
        provider: evaluation.samples[0]?.source.provider ?? 'OPEN_METEO',
        sampling: evaluation.samples[0]?.sample.strategyVersion ?? 'terrain-sampling-mvp-v1',
      }),
      sourceVersion: evaluation.samples[0]?.source.sourceDataset ?? null,
      validAt: new Date(analysis.inputSnapshot.route.scheduledAt),
    });
    await manager.getRepository(AnalysisProviderSnapshot).save(provider);
    for (const finding of evaluation.findings) {
      const sample = finding.sample;
      const segment = sample === null ? null : (segments.get(sample.sample.segmentIndex) ?? null);
      await manager.query(
        `INSERT INTO \`risk_findings\` (
          \`flight_analysis_id\`, \`analysis_segment_id\`, \`code\`, \`finding_key\`, \`finding_metadata_version\`,
          \`severity\`, \`is_blocker\`, \`message\`, \`recommendation\`, \`distance_meters\`, \`source_metadata\`, \`location\`, \`location_metadata\`
        ) VALUES (?, ?, ?, ?, ?, ?, FALSE, ?, ?, ?, ?, ${sample === null ? 'NULL' : 'ST_SRID(ST_GeomFromText(?), 4326)'}, ?)`,
        [
          analysis.id,
          segment?.id ?? null,
          finding.code,
          sha256CanonicalJson({
            analysisId: analysis.id,
            code: finding.code,
            ruleVersion: TERRAIN_CLEARANCE_CALCULATION_VERSION,
            sampleKey: sample?.sample.sampleKey ?? 'summary',
          }),
          TERRAIN_CLEARANCE_CALCULATION_VERSION,
          finding.severity,
          this.findingMessage(finding),
          finding.recommendation,
          sample === null ? null : sample.sample.cumulativeDistanceMeters.toFixed(3),
          JSON.stringify(sourceMetadata(sample, finding)),
          ...(sample === null ? [] : [pointWkt(sample)]),
          JSON.stringify(sample === null ? null : locationMetadata(sample)),
        ],
      );
    }
  }

  private coverageMetadata(evaluation: TerrainEvaluationResult): ProviderCoverageMetadata {
    return {
      coveredDistanceMeters: evaluation.summary.coveredDistanceMeters,
      homeAvailable: evaluation.summary.homeAvailable,
      longestMissingGapMeters: evaluation.summary.longestMissingGapMeters,
      maximumElevationDeltaMeters: evaluation.summary.maximumElevationDeltaMeters,
      maximumTerrainElevationMeters: evaluation.summary.maximumTerrainElevationMeters,
      minimumCoverageRatio: this.config.minimumCoverageRatio,
      missingDistanceMeters: evaluation.summary.missingDistanceMeters,
      minimumClearanceMeters: evaluation.summary.minimumClearanceMeters,
      requestedSampleCount: evaluation.summary.requestedSampleCount,
      sampleCount: evaluation.summary.requestedSampleCount,
      status: evaluation.summary.status,
      successfulSampleCount: evaluation.summary.successfulSampleCount,
      usableSampleCount: evaluation.summary.successfulSampleCount,
      usableSampleRatio: evaluation.summary.coverageRatio,
    };
  }

  private qualityMetadata(
    evaluation: TerrainEvaluationResult,
    collection: Awaited<ReturnType<TerrainElevationCollectionService['collect']>>,
  ): ProviderQualityMetadata {
    return {
      horizontalResolutionMeters: evaluation.samples[0]?.source.horizontalResolutionMeters ?? null,
      sourceDataset: collection.providerCapabilities.sourceDataset,
      sourceLicenseUrl: collection.providerCapabilities.licenseUrl,
      sourceUrl: collection.providerCapabilities.sourceUrl,
      terrainCalculationVersion: TERRAIN_CLEARANCE_CALCULATION_VERSION,
      verticalDatum: evaluation.samples[0]?.source.verticalDatum ?? 'UNKNOWN',
      flags: collection.failureCodes.length === 0 ? [] : ['PROVIDER_FAILURE'],
      samplingStrategyVersion:
        evaluation.samples[0]?.sample.strategyVersion ?? 'terrain-sampling-mvp-v1',
    };
  }

  private earliestFetch(evaluation: TerrainEvaluationResult): Date | null {
    const fetched = evaluation.samples
      .map((sample) => date(sample.source.fetchedAt))
      .filter((value): value is Date => value !== null);
    return fetched.length === 0
      ? null
      : new Date(Math.min(...fetched.map((value) => value.getTime())));
  }

  private findingMessage(finding: TerrainEvaluationFinding): string {
    switch (finding.code) {
      case 'TERRAIN_CLEARANCE_LOW':
        return 'Estimated terrain clearance is below the configured planning threshold.';
      case 'TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE':
        return 'The planned route altitude is below the terrain-surface estimate at this sample.';
      case 'TERRAIN_ELEVATION_CHANGE_LARGE':
        return 'Terrain elevation changes substantially between nearby route samples.';
      case 'TERRAIN_COVERAGE_LOW':
        return 'Terrain coverage is incomplete, so clearance cannot be estimated for the full route.';
      case 'TERRAIN_DATA_LOW_RESOLUTION':
        return 'Terrain data resolution is lower than the configured planning threshold.';
      case 'TERRAIN_DATA_UNAVAILABLE':
        return 'Terrain data is unavailable for this analysis.';
    }
  }
}
