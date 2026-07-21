import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

describe('weather analysis schema migration', () => {
  it('creates immutable per-analysis weather snapshots and adds the weather provider stage', async () => {
    const source = await readFile(
      resolve(
        __dirname,
        '../src/database/migrations/1784533000000-CreateAnalysisWeatherSnapshots.ts',
      ),
      'utf8',
    );

    expect(source).toMatch(/CREATE TABLE\s+\\`analysis_weather_snapshots\\`/);
    expect(source).toContain('WEATHER_DATA_COLLECTION');
    expect(source).toContain("ENUM('FOUNDATION', 'RESTRICTED_ZONES', 'WEATHER')");
    expect(source).toContain('uq_analysis_weather_snapshots_analysis_sample_key');
    expect(source).toMatch(
      /FOREIGN KEY \(\\`flight_analysis_id\\`\) REFERENCES \\`flight_analyses\\`/,
    );
    expect(source).toContain('ENGINE=InnoDB');
  });

  it('adds versioned weather result status and evaluation progress without rewriting M7.3', async () => {
    const source = await readFile(
      resolve(__dirname, '../src/database/migrations/1784534000000-AddWeatherEvaluationOutput.ts'),
      'utf8',
    );

    expect(source).toContain('WEATHER_EVALUATION');
    expect(source).toContain(
      "ENUM('SUCCESS', 'FAILED', 'STALE_FALLBACK', 'UNSUPPORTED', 'MISSING_FIELDS')",
    );
    expect(source).toContain('failure_code');
    expect(source).toContain('normalized_payload');
  });
});
