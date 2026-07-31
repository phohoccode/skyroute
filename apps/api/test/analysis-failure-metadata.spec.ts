import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { AddAnalysisFailureMetadata1784551000000 } from '@api/database/migrations/1784551000000-AddAnalysisFailureMetadata';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

describe('analysis failure metadata schema', () => {
  it('maps the failed stage and retryability columns', () => {
    const columns = getMetadataArgsStorage().filterColumns(FlightAnalysis);

    expect(columns.find((column) => column.propertyName === 'failedStage')?.options).toMatchObject({
      length: 80,
      name: 'failed_stage',
      nullable: true,
      type: 'varchar',
    });
    expect(
      columns.find((column) => column.propertyName === 'failureRetryable')?.options,
    ).toMatchObject({
      name: 'failure_retryable',
      nullable: true,
      type: 'boolean',
    });
  });

  it('adds, backfills and safely removes failure metadata', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddAnalysisFailureMetadata1784551000000();

    await migration.up(queryRunner);
    expect(queries[0]).toContain('failed_stage');
    expect(queries[0]).toContain('failure_retryable');
    expect(queries[1]).toContain('WEATHER_DATA_COLLECTION');
    expect(queries[1]).toContain('ANALYSIS_PROCESSING_FAILED');

    await migration.down(queryRunner);
    expect(queries.at(-1)).toContain('DROP COLUMN `failed_stage`');
  });
});
