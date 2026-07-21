import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

describe('terrain analysis schema migration', () => {
  it('persists immutable, ordered terrain samples with MySQL spatial and restrict constraints', async () => {
    const source = await readFile(
      resolve(__dirname, '../src/database/migrations/1784535000000-AddTerrainAnalysisOutput.ts'),
      'utf8',
    );

    expect(source).toContain('CREATE TABLE \\`analysis_terrain_samples\\`');
    expect(source).toContain('POINT NOT NULL SRID 4326');
    expect(source).toContain('SPATIAL INDEX');
    expect(source).toContain('uq_analysis_terrain_samples_analysis_sample_key');
    expect(source).toContain('ON DELETE RESTRICT ON UPDATE RESTRICT');
    expect(source).toContain('TERRAIN_DATA_COLLECTION');
    expect(source).toContain("'TERRAIN'");
    expect(source).toContain('ENGINE=InnoDB');
  });
});
