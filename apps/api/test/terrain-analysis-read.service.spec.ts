import { describe, expect, it } from 'vitest';

import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';
import { TerrainAnalysisReadService } from '@api/modules/terrain/terrain-analysis-read.service';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { AnalysisTerrainSample } from '@api/modules/analyses/entities/analysis-terrain-sample.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
  RiskFindingSeverity,
} from '@api/modules/analyses/entities/analysis.enums';
import { UserRole } from '@api/modules/users/entities/user.enums';

const owner = { role: UserRole.USER, sessionId: 'session-1', userId: 'owner' };
const otherUser = { role: UserRole.USER, sessionId: 'session-2', userId: 'other' };

function chain<T>(result: T) {
  const builder = {
    andWhere: () => builder,
    getOne: () => Promise.resolve(result),
    innerJoinAndSelect: () => builder,
    where: () => builder,
  };
  return builder;
}

function dataSource(owned: boolean) {
  const analysis = owned
    ? ({
        id: '101',
        routeVersion: 2,
        status: FlightAnalysisStatus.COMPLETED,
        flightPlan: { routeVersion: 2 },
      } as FlightAnalysis)
    : null;
  const provider = {
    coverageMetadata: {
      coveredDistanceMeters: 100,
      longestMissingGapMeters: 0,
      missingDistanceMeters: 0,
      requestedSampleCount: 2,
      status: 'SUCCEEDED' as const,
      successfulSampleCount: 2,
      usableSampleRatio: 1,
    },
    freshnessStatus: ProviderFreshnessStatus.FRESH,
    providerName: 'Fixture DEM',
    providerType: AnalysisProviderType.TERRAIN,
    qualityMetadata: { horizontalResolutionMeters: 90, verticalDatum: 'PROVIDER_DEFINED' },
  } as AnalysisProviderSnapshot;
  const samples = [
    {
      clearanceMeters: '80.000',
      cumulativeDistanceMeters: '0.000',
      latitude: '16.0000000',
      longitude: '108.0000000',
      occurrenceType: 'HOME',
      plannedAltitudeMeters: '110.000',
      sampleKey: 'home',
      segmentIndex: 0,
      segmentType: 'OUTBOUND',
      status: 'SUCCESS',
      terrainElevationMeters: '30.000',
    },
  ] as AnalysisTerrainSample[];
  const findings = [
    {
      code: 'TERRAIN_CLEARANCE_LOW',
      distanceMeters: '80.000',
      findingMetadataVersion: 'terrain-clearance-mvp-v1',
      message: 'Estimated terrain clearance is below the configured planning threshold.',
      recommendation: 'Review the route altitude.',
      severity: RiskFindingSeverity.WARNING,
      sourceMetadata: { terrain: { sampleKey: 'home' }, thresholdMeters: 100 },
    },
  ] as RiskFinding[];
  return {
    getRepository(entity: unknown) {
      if (entity === FlightAnalysis) return { createQueryBuilder: () => chain(analysis) };
      if (entity === AnalysisProviderSnapshot) return { findOne: () => Promise.resolve(provider) };
      if (entity === AnalysisTerrainSample) return { find: () => Promise.resolve(samples) };
      if (entity === RiskFinding) return { find: () => Promise.resolve(findings) };
      throw new Error('Unexpected repository');
    },
  };
}

describe('TerrainAnalysisReadService', () => {
  it('returns ordered immutable terrain output only to the owner without provider internals', async () => {
    const response = await new TerrainAnalysisReadService(dataSource(true) as never).getOwned(
      owner,
      '101',
    );

    expect(response.provider).toMatchObject({
      name: 'Fixture DEM',
      state: 'AVAILABLE',
      status: 'SUCCEEDED',
    });
    expect(response.samples).toHaveLength(1);
    expect(response.samples[0]).toMatchObject({ sampleKey: 'home', terrainElevationMeters: 30 });
    expect(response.findings[0]).toMatchObject({
      code: 'TERRAIN_CLEARANCE_LOW',
      sampleKey: 'home',
    });
    expect(JSON.stringify(response)).not.toContain('source_metadata');
  });

  it('uses the same not-found response for another owner', async () => {
    await expect(
      new TerrainAnalysisReadService(dataSource(false) as never).getOwned(otherUser, '101'),
    ).rejects.toBeInstanceOf(FlightPlanNotFoundException);
  });
});
