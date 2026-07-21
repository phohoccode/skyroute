import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { SafetyRuleResolver } from '../src/modules/safety-rules/safety-rule-resolver.service';
import { seedSafetyRules } from '../src/modules/safety-rules/safety-rule.seed';
import {
  calculateSafetyConfidence,
  calculateSafetyScore,
  resolveSafetyStatus,
} from '../src/modules/safety-rules/safety-scoring.policy';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });

async function run(): Promise<void> {
  const database = `skyroute_m10_scoring_verify_${Date.now()}`;
  const options = createDatabaseOptions(process.env);
  const admin = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let dataSource: DataSource | undefined;
  let created = false;
  try {
    await admin.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(createDatabaseOptions({ ...process.env, DB_DATABASE: database }));
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    assert.deepEqual(await seedSafetyRules(dataSource), { inserted: 21, skipped: 0 });
    assert.deepEqual(await seedSafetyRules(dataSource), { inserted: 0, skipped: 21 });
    const resolver = new SafetyRuleResolver(dataSource);
    assert.equal(
      (await resolver.resolveFor(new Date('2030-01-01T00:00:00.000Z'))).version,
      'mvp-v2',
    );

    const score = calculateSafetyScore([
      {
        category: 'WEATHER',
        evaluationOrder: 1,
        penaltyKey: 'weather-warning',
        points: 10,
        ruleCode: 'SAFETY_WEATHER_TEST',
      },
    ]);
    const confidence = calculateSafetyConfidence({
      batteryConfidence: 100,
      hasCompleteRuleEvidence: true,
      providerStates: [
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'WEATHER',
          qualityWarning: false,
        },
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'TERRAIN',
          qualityWarning: false,
        },
        {
          confidence: 100,
          current: true,
          present: true,
          provider: 'RESTRICTED_ZONES',
          qualityWarning: false,
        },
      ],
      unresolvedCount: 0,
    });
    assert.equal(score.finalScore, 90);
    assert.equal(confidence.level, 'HIGH');
    assert.equal(
      resolveSafetyStatus({
        confidence,
        hasBlockers: true,
        penalties: [],
        requiredProvidersPresent: true,
        score: calculateSafetyScore([]),
        unresolvedCount: 0,
      }).status,
      'BLOCKED',
    );
    assert.equal(
      resolveSafetyStatus({
        confidence,
        hasBlockers: false,
        penalties: [
          {
            category: 'WEATHER',
            evaluationOrder: 1,
            penaltyKey: 'weather-warning',
            points: 10,
            ruleCode: 'SAFETY_WEATHER_TEST',
          },
        ],
        requiredProvidersPresent: true,
        score,
        unresolvedCount: 0,
      }).status,
      'WARNING',
    );
    process.stdout.write(
      'M10 scoring migration, seed, score, confidence, and status verification passed.\n',
    );
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await admin.query(`DROP DATABASE \`${database}\``);
    await admin.end();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
