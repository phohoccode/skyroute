import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { SafetyRuleResolver } from '../src/modules/safety-rules/safety-rule-resolver.service';
import { SafetyRuleSet } from '../src/modules/safety-rules/entities/safety-rule-set.entity';
import {
  MVP_SAFETY_RULE_SET,
  MVP_SCORING_SAFETY_RULE_SET,
  SafetyRuleSeedConflictError,
  seedSafetyRules,
  safetyRuleSetHash,
} from '../src/modules/safety-rules/safety-rule.seed';

type SafetyRuleRow = Readonly<{ reason_code: string }>;

function isSafetyRuleRows(value: unknown): value is readonly SafetyRuleRow[] {
  return (
    Array.isArray(value) &&
    value.every((row) => {
      if (typeof row !== 'object' || row === null) return false;
      const candidate = row as Readonly<Record<string, unknown>>;
      return typeof candidate['reason_code'] === 'string';
    })
  );
}

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });

async function run(): Promise<void> {
  const database = `skyroute_m10_verify_${Date.now()}`;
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

    const first = await seedSafetyRules(dataSource);
    const second = await seedSafetyRules(dataSource);
    assert.equal(first.inserted, 21);
    assert.equal(second.inserted, 0);
    assert.equal(second.skipped, 21);

    const resolver = new SafetyRuleResolver(dataSource);
    const resolved = await resolver.resolveFor(new Date('2030-01-01T00:00:00.000Z'));
    assert.equal(resolved.version, MVP_SCORING_SAFETY_RULE_SET.version);
    assert.equal(resolved.status, 'PUBLISHED');
    const queriedRuleRows: unknown = await dataSource.query(
      'SELECT `code`, `reason_code`, `evidence_required` FROM `safety_rules` ORDER BY `evaluation_order`',
    );
    if (!isSafetyRuleRows(queriedRuleRows)) throw new Error('Expected typed safety-rule rows');
    const ruleRows = queriedRuleRows;
    assert.equal(ruleRows.length, 19);
    assert.ok(ruleRows.every((row) => row.reason_code.length > 0));
    const v1 = await resolver.resolveExact(
      (
        await dataSource
          .getRepository(SafetyRuleSet)
          .findOneByOrFail({ version: MVP_SAFETY_RULE_SET.version })
      ).id,
      MVP_SAFETY_RULE_SET.version,
      safetyRuleSetHash(MVP_SAFETY_RULE_SET),
    );
    assert.equal(v1.version, MVP_SAFETY_RULE_SET.version);

    await assert.rejects(
      () =>
        seedSafetyRules(dataSource!, {
          ...MVP_SAFETY_RULE_SET,
          description: 'conflicting immutable version',
        }),
      SafetyRuleSeedConflictError,
    );
    process.stdout.write(
      'M10 safety-rule schema, resolution, and idempotent seed verification passed.\n',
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
