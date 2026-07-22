import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { AnalysisQueueService } from '../src/modules/analyses/analysis-queue.service';
import { AnalysisProviderSnapshot } from '../src/modules/analyses/entities/analysis-provider-snapshot.entity';
import { AdminProviderStatusService } from '../src/modules/admin/admin-provider-status.service';
import { AuditReadService } from '../src/modules/audit/audit-read.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import {
  AuditAction,
  AuditEntityType,
  AuditResult,
} from '../src/modules/audit/entities/audit-log.enums';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';
import {
  environmentFilePaths,
  parseApplicationEnvironment,
  parseDatabaseEnvironment,
} from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { DatabaseHealthIndicator } from '../src/modules/health/database-health.indicator';
import { RedisClientService } from '../src/modules/health/redis-client.service';
import { RedisHealthIndicator } from '../src/modules/health/redis-health.indicator';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

async function run(): Promise<void> {
  const databaseEnvironment = parseDatabaseEnvironment(process.env);
  const environment = parseApplicationEnvironment(process.env);
  const suffix = `${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const database = `skyroute_m12_complete_${suffix}`;
  const adminConnection = await createConnection({
    host: databaseEnvironment.DB_HOST,
    password: databaseEnvironment.DB_PASSWORD,
    port: databaseEnvironment.DB_PORT,
    user: databaseEnvironment.DB_USERNAME,
  });
  let created = false;
  let dataSource: DataSource | undefined;
  let queue: AnalysisQueueService | undefined;
  let redisClient: RedisClientService | undefined;
  try {
    await adminConnection.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);

    const users = dataSource.getRepository(User);
    const actor = await users.save(
      users.create({
        archivedAt: null,
        displayName: 'M12 Complete Admin',
        email: `m12-complete-${randomUUID()}@example.test`,
        passwordHash: 'verifier-only-placeholder',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    );
    const requestId = `m12-complete-${randomUUID()}`;
    await dataSource.query(
      `INSERT INTO audit_logs
        (actor_user_id, actor_role, actor_status, actor_identifier, action, entity_type,
         entity_id, before_snapshot, after_snapshot, changed_fields, request_id,
         request_method, request_path, result, metadata_version, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), ?, ?, ?, ?, ?, CAST(? AS JSON))`,
      [
        actor.id,
        actor.role,
        actor.status,
        actor.email,
        AuditAction.USER_LOCKED,
        AuditEntityType.USER,
        actor.id,
        JSON.stringify({ version: 1, fields: { status: 'ACTIVE' } }),
        JSON.stringify({
          version: 1,
          fields: { authorization: 'Bearer legacy-token', status: 'LOCKED' },
        }),
        JSON.stringify(['status']),
        requestId,
        'POST',
        `/admin/users/${actor.id}/actions/lock`,
        AuditResult.SUCCEEDED,
        'v1',
        JSON.stringify({ version: 1, fields: { reason: 'verification' } }),
      ],
    );

    const audit = new AuditReadService(dataSource.getRepository(AuditLog));
    const listed = await audit.list({
      action: AuditAction.USER_LOCKED,
      actorId: actor.id,
      changedField: 'status',
      entityId: actor.id,
      entityType: AuditEntityType.USER,
      page: 1,
      pageSize: 1,
      requestId,
      result: AuditResult.SUCCEEDED,
    });
    assert.equal(listed.total, 1);
    assert.equal(listed.items.length, 1);
    assert.equal('before' in listed.items[0], false);
    const detail = await audit.get(listed.items[0].id);
    assert.equal(detail.redaction.applied, true);
    assert.match(JSON.stringify(detail.after), /\[REDACTED\]/);
    assert.equal(
      detail.diff.some((item) => item.path === 'fields.status'),
      true,
    );
    await assert.rejects(() =>
      dataSource!.query('UPDATE audit_logs SET request_id = ? WHERE id = ?', [
        'tampered',
        listed.items[0].id,
      ]),
    );
    await assert.rejects(() =>
      dataSource!.query('DELETE FROM audit_logs WHERE id = ?', [listed.items[0].id]),
    );

    const health = { timeoutMs: environment.HEALTH_CHECK_TIMEOUT_MS };
    const redis = { host: environment.REDIS_HOST, port: environment.REDIS_PORT };
    redisClient = new RedisClientService(redis, health);
    queue = new AnalysisQueueService(redis, {
      prefix: `${environment.ANALYSIS_QUEUE_PREFIX}:m12-complete:${suffix}`,
      workerConcurrency: 1,
      workerEnabled: false,
    });
    queue.onModuleInit();
    const config = new ConfigService({
      health,
      objectStorage: {
        accessKey: environment.OBJECT_STORAGE_ACCESS_KEY || process.env.MINIO_ROOT_USER || '',
        bucket: environment.OBJECT_STORAGE_BUCKET,
        endpoint: environment.OBJECT_STORAGE_ENDPOINT,
        forcePathStyle: environment.OBJECT_STORAGE_FORCE_PATH_STYLE,
        region: environment.OBJECT_STORAGE_REGION,
        secretKey: environment.OBJECT_STORAGE_SECRET_KEY || process.env.MINIO_ROOT_PASSWORD || '',
      },
    });
    const providerStatus = new AdminProviderStatusService(
      new DatabaseHealthIndicator(dataSource, health),
      new RedisHealthIndicator(redisClient),
      queue,
      config,
      dataSource.getRepository(AnalysisProviderSnapshot),
    );
    const status = await providerStatus.get(true);
    for (const required of ['API', 'MYSQL', 'REDIS', 'ANALYSIS_QUEUE', 'OBJECT_STORAGE']) {
      assert.equal(
        status.components.find((component) => component.key === required)?.status,
        'UP',
        `${required} is not UP: ${JSON.stringify(status)}`,
      );
    }
    assert.doesNotMatch(
      JSON.stringify(status),
      /accessKey|secretKey|password|connectionString|OBJECT_STORAGE_ENDPOINT/i,
    );
    process.stdout.write('M12 audit read and provider status verification passed.\n');
  } finally {
    if (queue !== undefined) {
      try {
        await queue.getQueue().obliterate({ force: true });
      } finally {
        await queue.onModuleDestroy();
      }
    }
    if (redisClient !== undefined) await redisClient.onModuleDestroy();
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await adminConnection.query(`DROP DATABASE \`${database}\``);
    await adminConnection.end();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exitCode = 1;
});
