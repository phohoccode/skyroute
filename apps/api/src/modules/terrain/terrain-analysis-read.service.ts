import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { AnalysisTerrainSample } from '@api/modules/analyses/entities/analysis-terrain-sample.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';

import { TERRAIN_CLEARANCE_CALCULATION_VERSION } from './terrain-evaluation';

type TerrainProviderState = 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
type TerrainProviderStatus = 'FAILED' | 'PARTIAL' | 'SUCCEEDED' | null;

export type TerrainAnalysisResponse = Readonly<{
  analysisId: string;
  disclaimerCodes: readonly ['TERRAIN_DEM_LIMITED', 'TERRAIN_NOT_AVIATION_OR_SURVEY_DATA'];
  findings: readonly Readonly<{
    code: string;
    measuredValue: number | null;
    message: string;
    recommendation: string | null;
    sampleKey: string | null;
    severity: string;
    threshold: number | null;
  }>[];
  gaps: readonly Readonly<{ endDistanceMeters: number; startDistanceMeters: number }>[];
  outdated: boolean;
  provider: Readonly<{
    attribution: Readonly<{
      licenseUrl: string | null;
      required: boolean;
      sourceUrl: string | null;
    }>;
    coverage: Readonly<{
      coveredDistanceMeters: number;
      longestMissingGapMeters: number;
      missingDistanceMeters: number;
      ratio: number;
      requestedSampleCount: number;
      successfulSampleCount: number;
    }>;
    freshness: ProviderFreshnessStatus | null;
    horizontalResolutionMeters: number | null;
    name: string | null;
    samplingStrategyVersion: string | null;
    sourceDataset: string | null;
    state: TerrainProviderState;
    status: TerrainProviderStatus;
    verticalDatum: string | null;
  }>;
  routeVersion: number;
  samples: readonly Readonly<{
    clearanceMeters: number | null;
    cumulativeDistanceMeters: number;
    latitude: number;
    longitude: number;
    occurrenceType: string;
    plannedAltitudeMeters: number | null;
    sampleKey: string;
    segmentIndex: number;
    segmentType: string;
    status: string;
    terrainElevationMeters: number | null;
  }>[];
  summary: Readonly<{
    maximumElevationDeltaMeters: number | null;
    maximumTerrainElevationMeters: number | null;
    minimumClearanceMeters: number | null;
  }>;
}>;

function numeric(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function terrainFinding(finding: RiskFinding): boolean {
  return finding.findingMetadataVersion === TERRAIN_CLEARANCE_CALCULATION_VERSION;
}

@Injectable()
export class TerrainAnalysisReadService {
  public constructor(private readonly dataSource: DataSource) {}

  public async getOwned(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<TerrainAnalysisResponse> {
    const analysis = await this.dataSource
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .getOne();
    if (analysis === null) throw new FlightPlanNotFoundException();
    const [provider, samples, findings] = await Promise.all([
      this.dataSource.getRepository(AnalysisProviderSnapshot).findOne({
        where: { flightAnalysisId: analysis.id, providerType: AnalysisProviderType.TERRAIN },
      }),
      this.dataSource.getRepository(AnalysisTerrainSample).find({
        order: { cumulativeDistanceMeters: 'ASC', id: 'ASC' },
        where: { flightAnalysisId: analysis.id },
      }),
      this.dataSource.getRepository(RiskFinding).find({
        order: { id: 'ASC' },
        where: {
          flightAnalysisId: analysis.id,
          findingMetadataVersion: TERRAIN_CLEARANCE_CALCULATION_VERSION,
        },
      }),
    ]);
    const coverage = provider?.coverageMetadata;
    const quality = provider?.qualityMetadata;
    return {
      analysisId: analysis.id,
      disclaimerCodes: ['TERRAIN_DEM_LIMITED', 'TERRAIN_NOT_AVIATION_OR_SURVEY_DATA'],
      findings: findings.filter(terrainFinding).map((finding) => ({
        code: finding.code,
        measuredValue: numeric(finding.distanceMeters),
        message: finding.message,
        recommendation: finding.recommendation,
        sampleKey: finding.sourceMetadata?.terrain?.sampleKey ?? null,
        severity: finding.severity,
        threshold: finding.sourceMetadata?.thresholdMeters ?? null,
      })),
      gaps: this.gaps(samples),
      outdated: analysis.routeVersion !== analysis.flightPlan.routeVersion,
      provider: {
        attribution: {
          licenseUrl: quality?.sourceLicenseUrl ?? null,
          required: true,
          sourceUrl: quality?.sourceUrl ?? null,
        },
        coverage: {
          coveredDistanceMeters: coverage?.coveredDistanceMeters ?? 0,
          longestMissingGapMeters: coverage?.longestMissingGapMeters ?? 0,
          missingDistanceMeters: coverage?.missingDistanceMeters ?? 0,
          ratio: coverage?.usableSampleRatio ?? 0,
          requestedSampleCount: coverage?.requestedSampleCount ?? coverage?.sampleCount ?? 0,
          successfulSampleCount:
            coverage?.successfulSampleCount ?? coverage?.usableSampleCount ?? 0,
        },
        freshness: provider?.freshnessStatus ?? null,
        horizontalResolutionMeters: quality?.horizontalResolutionMeters ?? null,
        name: provider?.providerName ?? null,
        samplingStrategyVersion: quality?.samplingStrategyVersion ?? null,
        sourceDataset: quality?.sourceDataset ?? null,
        state:
          provider === null
            ? analysis.status === FlightAnalysisStatus.FAILED
              ? 'UNAVAILABLE'
              : 'NOT_RUN'
            : 'AVAILABLE',
        status: coverage?.status ?? null,
        verticalDatum: quality?.verticalDatum ?? null,
      },
      routeVersion: analysis.routeVersion,
      samples: samples.map((sample) => ({
        clearanceMeters: numeric(sample.clearanceMeters),
        cumulativeDistanceMeters: Number(sample.cumulativeDistanceMeters),
        latitude: Number(sample.latitude),
        longitude: Number(sample.longitude),
        occurrenceType: sample.occurrenceType,
        plannedAltitudeMeters: numeric(sample.plannedAltitudeMeters),
        sampleKey: sample.sampleKey,
        segmentIndex: sample.segmentIndex,
        segmentType: sample.segmentType,
        status: sample.status,
        terrainElevationMeters: numeric(sample.terrainElevationMeters),
      })),
      summary: {
        maximumElevationDeltaMeters: coverage?.maximumElevationDeltaMeters ?? null,
        maximumTerrainElevationMeters:
          coverage?.maximumTerrainElevationMeters ?? this.maximumTerrainElevation(samples),
        minimumClearanceMeters: coverage?.minimumClearanceMeters ?? null,
      },
    };
  }

  private gaps(samples: readonly AnalysisTerrainSample[]): TerrainAnalysisResponse['gaps'] {
    const gaps: Array<{ endDistanceMeters: number; startDistanceMeters: number }> = [];
    let start: number | null = null;
    for (const sample of samples) {
      const missing = sample.status !== 'SUCCESS' || sample.terrainElevationMeters === null;
      const distance = Number(sample.cumulativeDistanceMeters);
      if (missing && start === null) start = distance;
      if (!missing && start !== null) {
        gaps.push({ endDistanceMeters: distance, startDistanceMeters: start });
        start = null;
      }
    }
    const end = samples.at(-1);
    if (start !== null && end !== undefined) {
      gaps.push({
        endDistanceMeters: Number(end.cumulativeDistanceMeters),
        startDistanceMeters: start,
      });
    }
    return gaps;
  }

  private maximumTerrainElevation(samples: readonly AnalysisTerrainSample[]): number | null {
    const elevations = samples
      .map((sample) => numeric(sample.terrainElevationMeters))
      .filter((value): value is number => value !== null);
    return elevations.length === 0 ? null : Math.max(...elevations);
  }
}
