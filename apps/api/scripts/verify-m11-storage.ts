import 'reflect-metadata';

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { StructuredLoggerService } from '../src/common/logging/structured-logger.service';
import { environmentFilePaths, parseApplicationEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { FlightLogSourceFile } from '../src/modules/flight-logs/entities/flight-log-source-file.entity';
import { FlightLogSourceFileStorageStatus } from '../src/modules/flight-logs/entities/flight-log.enums';
import {
  FLIGHT_LOG_OBJECT_STORAGE,
  FlightLogStorageError,
  type FlightLogObjectStorage,
  type PutOriginalInput,
  type StoredOriginal,
} from '../src/modules/flight-logs/storage/flight-log-object-storage';
import { FlightLogSourceFileStorageService } from '../src/modules/flight-logs/storage/flight-log-source-file-storage.service';
import { S3FlightLogObjectStorage } from '../src/modules/flight-logs/storage/s3-flight-log-object-storage.service';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

type CountRow = Readonly<{ count: string | number }>;
type IndexRow = Readonly<{ Key_name: string }>;
type ConstraintRow = Readonly<{ CONSTRAINT_NAME: string }>;

function firstCount(value: unknown): number {
  if (!Array.isArray(value) || value.length !== 1) throw new Error('Expected one count row');
  const row = value[0] as CountRow;
  return Number(row.count);
}

async function readStream(storage: FlightLogObjectStorage, key: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of (await storage.getOriginalStream(key)) as AsyncIterable<unknown>) {
    if (typeof chunk === 'string' || chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
    else throw new Error('Expected a byte stream');
  }
  return Buffer.concat(chunks);
}

class TrackingStorage implements FlightLogObjectStorage {
  public readonly keys = new Set<string>();
  public constructor(private readonly delegate: FlightLogObjectStorage) {}
  public async putOriginal(input: PutOriginalInput): Promise<StoredOriginal> {
    const result = await this.delegate.putOriginal(input);
    this.keys.add(result.objectKey);
    return result;
  }
  public headOriginal(objectKey: string) {
    return this.delegate.headOriginal(objectKey);
  }
  public getOriginalStream(objectKey: string) {
    return this.delegate.getOriginalStream(objectKey);
  }
  public async deleteUncommittedOriginal(objectKey: string): Promise<void> {
    await this.delegate.deleteUncommittedOriginal(objectKey);
    this.keys.delete(objectKey);
  }
  public async copyToTrusted(
    objectKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ) {
    const key = await this.delegate.copyToTrusted(objectKey, expected);
    this.keys.add(key);
    return key;
  }
  public async copyToRejected(
    objectKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ) {
    const key = await this.delegate.copyToRejected(objectKey, expected);
    this.keys.add(key);
    return key;
  }
}

async function verifyMigrationCycle(dataSource: DataSource): Promise<void> {
  await dataSource.runMigrations();
  assert.equal(await dataSource.showMigrations(), false);
  const indexes = (await dataSource.query('SHOW INDEX FROM flight_log_source_files')) as IndexRow[];
  assert.ok(indexes.some((row) => row.Key_name === 'uq_flight_log_source_files_quarantine_key'));
  const constraints = (await dataSource.query(
    `SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'flight_log_source_files'`,
  )) as ConstraintRow[];
  assert.deepEqual(
    new Set(constraints.map((row) => row.CONSTRAINT_NAME)),
    new Set(['fk_flight_log_source_files_log', 'fk_flight_log_source_files_owner']),
  );

  await dataSource.undoLastMigration();
  const afterRevert = firstCount(
    await dataSource.query(
      `SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'flight_log_source_files'`,
    ),
  );
  assert.equal(afterRevert, 1);
  await dataSource.runMigrations();
  assert.equal(await dataSource.showMigrations(), false);
}

async function seedFixtures(
  dataSource: DataSource,
  identifiers: Readonly<{
    flightLogId: string;
    manualLogId: string;
    ownerId: string;
    planId: string;
  }>,
): Promise<void> {
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
  try {
    await dataSource.query(
      `INSERT INTO users (id, email, password_hash, display_name, role, status) VALUES (?, ?, ?, ?, 'USER', 'ACTIVE')`,
      [
        identifiers.ownerId,
        `m11-${randomUUID()}@example.test`,
        'not-a-real-credential',
        'M11 verifier',
      ],
    );
    await dataSource.query(
      `INSERT INTO flight_plans (id, owner_id, user_drone_id, battery_id, name, status, scheduled_at, reserve_percent) VALUES (?, ?, 1, 1, 'M11 verifier plan', 'DRAFT', '2030-01-01 00:00:00.000', 20)`,
      [identifiers.planId, identifiers.ownerId],
    );
    for (const [id, sourceType, title] of [
      [identifiers.flightLogId, 'CSV_UPLOAD', 'M11 CSV verifier'],
      [identifiers.manualLogId, 'MANUAL', 'M11 manual verifier'],
    ] as const)
      await dataSource.query(
        `INSERT INTO flight_logs (id, owner_id, flight_plan_id, source_type, quality_status, quality_reason_code, quality_source, quality_updated_at, title, started_at, schema_version, validation_summary, prediction_selection_source) VALUES (?, ?, ?, ?, 'INCOMPLETE', 'USER_CONFIRMATION_REQUIRED', 'SYSTEM', '2030-01-01 00:00:00.000', ?, '2030-01-01 00:00:00.000', 'flight-log-mvp-v1', JSON_OBJECT('reasons', JSON_ARRAY(), 'version', 'flight-log-mvp-v1'), 'NONE')`,
        [id, identifiers.ownerId, identifiers.planId, sourceType, title],
      );
  } finally {
    await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
  }
}

async function run(): Promise<void> {
  const environment = parseApplicationEnvironment(process.env);
  const suffix = `${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const database = `skyroute_m11_verify_${suffix}`;
  const baseId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 100));
  const identifiers = {
    ownerId: baseId.toString(),
    planId: (baseId + 1n).toString(),
    flightLogId: (baseId + 2n).toString(),
    manualLogId: (baseId + 3n).toString(),
  };
  const objectStorage = {
    accessKey: environment.OBJECT_STORAGE_ACCESS_KEY || process.env.MINIO_ROOT_USER || '',
    bucket: environment.OBJECT_STORAGE_BUCKET || process.env.MINIO_BUCKET || '',
    endpoint: environment.OBJECT_STORAGE_ENDPOINT,
    forcePathStyle: environment.OBJECT_STORAGE_FORCE_PATH_STYLE,
    region: environment.OBJECT_STORAGE_REGION,
    secretKey: environment.OBJECT_STORAGE_SECRET_KEY || process.env.MINIO_ROOT_PASSWORD || '',
  } as const;
  const admin = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  let app: INestApplicationContext | undefined;
  let dataSource: DataSource | undefined;
  let tracking: TrackingStorage | undefined;
  let created = false;

  try {
    await admin.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await verifyMigrationCycle(dataSource);
    await seedFixtures(dataSource, identifiers);

    const config = new ConfigService({ objectStorage });
    const adapter = new S3FlightLogObjectStorage(config);
    tracking = new TrackingStorage(adapter);

    @Module({
      providers: [
        CorrelationContextService,
        StructuredLoggerService,
        FlightLogSourceFileStorageService,
        { provide: ConfigService, useValue: config },
        { provide: DataSource, useValue: dataSource },
        { provide: S3FlightLogObjectStorage, useValue: adapter },
        { provide: FLIGHT_LOG_OBJECT_STORAGE, useValue: tracking },
      ],
    })
    class M11StorageVerifierModule {}

    app = await NestFactory.createApplicationContext(M11StorageVerifierModule, { logger: false });
    const service = app.get(FlightLogSourceFileStorageService);
    const csv = Buffer.from(
      'timestamp,latitude,longitude,altitude_meters,battery_percent\n2030-01-01T00:00:00Z,10.1,106.2,20,95\n',
    );
    const upload: PutOriginalInput = {
      content: csv,
      contentType: 'text/csv',
      filename: 'flight-log.csv',
      flightLogId: identifiers.flightLogId,
      ownerId: identifiers.ownerId,
      schemaVersion: 'flight-log-csv-mvp-v1',
    };

    const first = await service.storeOriginal(upload);
    const second = await service.storeOriginal(upload);
    assert.notEqual(first.objectKey, second.objectKey);
    assert.match(first.objectKey, new RegExp(`^quarantine/${identifiers.ownerId}/`));
    assert.equal(first.storageStatus, FlightLogSourceFileStorageStatus.STORED);
    assert.equal(first.checksum, createHash('sha256').update(csv).digest('hex'));
    assert.equal(first.fileSizeBytes, String(csv.byteLength));
    assert.equal(first.csvSchemaVersion, 'flight-log-csv-mvp-v1');
    const head = await tracking.headOriginal(first.objectKey);
    assert.equal(head.sizeBytes, csv.byteLength);
    assert.equal(head.checksum, first.checksum);
    assert.deepEqual(await readStream(tracking, first.objectKey), csv);

    const loaded = await dataSource.getRepository(FlightLogSourceFile).findOneOrFail({
      relations: { flightLog: true },
      where: { id: first.id },
    });
    assert.equal(loaded.flightLog.id, identifiers.flightLogId);
    assert.equal(loaded.ownerId, identifiers.ownerId);
    assert.equal(
      firstCount(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM flight_log_source_files WHERE owner_id = ?',
          [identifiers.ownerId],
        ),
      ),
      2,
    );
    assert.equal(
      firstCount(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM flight_log_source_files WHERE flight_log_id = ?',
          [identifiers.manualLogId],
        ),
      ),
      0,
    );
    await assert.rejects(() =>
      dataSource!.query(
        `INSERT INTO flight_log_source_files (flight_log_id, owner_id, storage_bucket, object_key, original_filename, sanitized_filename, content_type, file_size_bytes, checksum_algorithm, checksum, csv_schema_version, storage_status, stored_at) SELECT flight_log_id, owner_id, storage_bucket, object_key, original_filename, sanitized_filename, content_type, file_size_bytes, checksum_algorithm, checksum, csv_schema_version, storage_status, stored_at FROM flight_log_source_files WHERE id = ?`,
        [first.id],
      ),
    );
    await assert.rejects(() =>
      dataSource!.query('DELETE FROM flight_logs WHERE id = ?', [identifiers.flightLogId]),
    );
    await assert.rejects(() =>
      dataSource!.query(
        `INSERT INTO flight_log_source_files (flight_log_id, owner_id, storage_bucket, object_key, original_filename, sanitized_filename, content_type, file_size_bytes, checksum_algorithm, checksum, csv_schema_version, storage_status, stored_at) VALUES (?, ?, ?, ?, 'bad.csv', 'bad.csv', 'text/csv', -1, 'sha256', ?, 'flight-log-csv-mvp-v1', 'STORED', NOW(3))`,
        [
          identifiers.flightLogId,
          identifiers.ownerId,
          objectStorage.bucket,
          `negative/${suffix}`,
          '0'.repeat(64),
        ],
      ),
    );

    const keysBeforeFailure = new Set(tracking.keys);
    await assert.rejects(
      () => service.storeOriginal({ ...upload, flightLogId: (baseId + 999n).toString() }),
      (error: unknown) =>
        error instanceof FlightLogStorageError &&
        error.code === 'FLIGHT_LOG_STORAGE_METADATA_FAILED',
    );
    assert.deepEqual(tracking.keys, keysBeforeFailure);

    const anonymous = await fetch(
      `${objectStorage.endpoint.replace(/\/$/, '')}/${objectStorage.bucket}/${first.objectKey}`,
    );
    assert.ok([401, 403, 404].includes(anonymous.status));

    const metadataBeforeUnavailable = firstCount(
      await dataSource.query('SELECT COUNT(*) AS count FROM flight_log_source_files'),
    );
    const unavailable = new S3FlightLogObjectStorage(
      new ConfigService({
        objectStorage: { ...objectStorage, endpoint: 'http://127.0.0.1:1' },
      }),
    );
    await assert.rejects(
      () => unavailable.putOriginal(upload),
      (error: unknown) =>
        error instanceof FlightLogStorageError && error.code === 'FLIGHT_LOG_STORAGE_UPLOAD_FAILED',
    );
    assert.equal(
      firstCount(await dataSource.query('SELECT COUNT(*) AS count FROM flight_log_source_files')),
      metadataBeforeUnavailable,
    );

    assert.equal(
      firstCount(await dataSource.query('SELECT COUNT(*) AS count FROM prediction_metrics')),
      0,
    );
    assert.equal(
      firstCount(
        await dataSource.query(
          `SELECT COUNT(*) AS count FROM flight_logs WHERE quality_status = 'CONFIRMED'`,
        ),
      ),
      0,
    );
    assert.equal(
      firstCount(
        await dataSource.query(`SELECT COUNT(*) AS count FROM flight_plans WHERE status = 'READY'`),
      ),
      0,
    );
    process.stdout.write('M11.3 MySQL and MinIO storage verification passed.\n');
  } finally {
    if (tracking !== undefined)
      for (const key of [...tracking.keys]) {
        try {
          await tracking.deleteUncommittedOriginal(key);
        } catch {
          // Preserve the primary verifier failure while attempting complete object cleanup.
        }
      }
    if (app !== undefined) await app.close();
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await admin.query(`DROP DATABASE \`${database}\``);
    await admin.end();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
