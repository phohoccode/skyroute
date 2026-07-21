import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { AddRestrictedZoneAnalysisOutput1784532000000 } from '@api/database/migrations/1784532000000-AddRestrictedZoneAnalysisOutput';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AnalysisProviderType,
  AnalysisProgressStage,
} from '@api/modules/analyses/entities/analysis.enums';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';

describe('restricted-zone analysis output schema', () => {
  const metadata = getMetadataArgsStorage();

  it('adds deterministic output identity and restricted-zone traceability metadata', () => {
    const findingColumns = metadata.filterColumns(RiskFinding);
    const providerColumns = metadata.filterColumns(AnalysisProviderSnapshot);
    const findingIdentity = metadata
      .filterIndices(RiskFinding)
      .find((item) => item.name === 'uq_risk_findings_flight_analysis_id_finding_key');
    const providerIdentity = metadata
      .filterIndices(AnalysisProviderSnapshot)
      .find((item) => item.name === 'uq_analysis_provider_snapshots_analysis_provider_source');

    expect(Object.values(AnalysisProviderType)).toEqual([
      'FOUNDATION',
      'RESTRICTED_ZONES',
      'WEATHER',
      'TERRAIN',
    ]);
    expect(Object.values(AnalysisProgressStage)).toContain('RESTRICTED_ZONE_ANALYSIS');
    expect(
      findingColumns.find((column) => column.propertyName === 'findingKey')?.options,
    ).toMatchObject({
      length: 64,
      nullable: true,
      type: 'char',
    });
    expect(
      findingColumns.find((column) => column.propertyName === 'restrictedZoneId')?.options,
    ).toMatchObject({
      name: 'restricted_zone_id',
      type: 'bigint',
      unsigned: true,
    });
    expect(
      findingColumns.find((column) => column.propertyName === 'distanceMeters')?.options,
    ).toMatchObject({
      precision: 14,
      scale: 3,
      type: 'decimal',
    });
    expect(
      providerColumns.find((column) => column.propertyName === 'providerType')?.options,
    ).toMatchObject({
      enum: AnalysisProviderType,
      name: 'provider_type',
    });
    expect(findingIdentity).toMatchObject({
      columns: ['flightAnalysisId', 'findingKey'],
      unique: true,
    });
    expect(providerIdentity).toMatchObject({
      columns: ['flightAnalysisId', 'providerType', 'sourceKey'],
      unique: true,
    });
  });

  it('migrates and rolls back only the restricted-zone analysis output fields', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddRestrictedZoneAnalysisOutput1784532000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain('RESTRICTED_ZONE_ANALYSIS');
    expect(schema).toContain('provider_type');
    expect(schema).toContain('source_key');
    expect(schema).toContain('finding_key');
    expect(schema).toContain('restricted_zone_id');
    expect(schema).toContain('distance_meters');
    expect(schema).toContain('fk_risk_findings_restricted_zone_id');

    await migration.down(queryRunner);
    expect(queries.at(-1)).toContain('MODIFY COLUMN `progress_stage`');
  });
});
