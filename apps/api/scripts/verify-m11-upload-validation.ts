import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { StructuredLoggerService } from '../src/common/logging/structured-logger.service';
import { environmentFilePaths, parseApplicationEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { FlightLog } from '../src/modules/flight-logs/entities/flight-log.entity';
import { FlightLogProcessingRun } from '../src/modules/flight-logs/entities/flight-log-processing-run.entity';
import { FlightLogSample } from '../src/modules/flight-logs/entities/flight-log-sample.entity';
import { FlightLogSourceFile } from '../src/modules/flight-logs/entities/flight-log-source-file.entity';
import {
  FlightLogProcessingStatus,
  FlightLogQualityStatus,
  FlightLogScanStatus,
  FlightLogSourceFileStorageStatus,
  PredictionMetricStatus,
} from '../src/modules/flight-logs/entities/flight-log.enums';
import { PredictionMetric } from '../src/modules/flight-logs/entities/prediction-metric.entity';
import { FlightLogCsvUploadService } from '../src/modules/flight-logs/flight-log-csv-upload.service';
import { FlightLogPlanNotFoundException } from '../src/modules/flight-logs/flight-log.exceptions';
import { FlightLogProcessingQueueService } from '../src/modules/flight-logs/flight-log-processing-queue.service';
import { FlightLogProcessingWorker } from '../src/modules/flight-logs/flight-log-processing.worker';
import type {
  FlightLogObjectStorage,
  PutOriginalInput,
  StoredOriginal,
} from '../src/modules/flight-logs/storage/flight-log-object-storage';
import { FlightLogSourceFileStorageService } from '../src/modules/flight-logs/storage/flight-log-source-file-storage.service';
import { S3FlightLogObjectStorage } from '../src/modules/flight-logs/storage/s3-flight-log-object-storage.service';
import { UserRole } from '../src/modules/users/entities/user.enums';
import { FlightLogSecurityProvenanceService } from '../src/modules/flight-logs/security/flight-log-security-provenance.service';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

class TrackingStorage implements FlightLogObjectStorage {
  public readonly keys = new Set<string>();

  public constructor(private readonly delegate: FlightLogObjectStorage) {}

  public async putOriginal(input: PutOriginalInput): Promise<StoredOriginal> {
    const stored = await this.delegate.putOriginal(input);
    this.keys.add(stored.objectKey);
    return stored;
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

function csvAt(timestamp: Date): Buffer {
  const first = new Date(timestamp.getTime() - 60_000).toISOString().replace('.000', '');
  const last = timestamp.toISOString().replace('.000', '');
  return Buffer.from(
    [
      'timestamp,latitude,longitude,altitude_m,battery_percent',
      `${first},10.7769,106.7009,20,90`,
      `${last},10.7770,106.7010,22,89`,
    ].join('\r\n'),
  );
}

async function waitForProcessing(
  dataSource: DataSource,
  flightLogId: string,
): Promise<FlightLogProcessingRun> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const run = await dataSource.getRepository(FlightLogProcessingRun).findOne({
      where: { flightLogId },
      order: { revision: 'DESC' },
    });
    if (run?.status === FlightLogProcessingStatus.COMPLETED) return run;
    if (run?.status === FlightLogProcessingStatus.FAILED)
      throw new Error(`Flight Log worker failed: ${run.failureCode ?? 'unknown failure'}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for the Flight Log worker.');
}

async function run(): Promise<void> {
  const environment = parseApplicationEnvironment(process.env);
  const suffix = `${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const database = `skyroute_m11_upload_verify_${suffix}`;
  const baseId = BigInt(Date.now()) * 1000n;
  const ownerId = baseId.toString();
  const planId = (baseId + 1n).toString();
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
  let dataSource: DataSource | undefined;
  let tracking: TrackingStorage | undefined;
  let queue: FlightLogProcessingQueueService | undefined;
  let worker: FlightLogProcessingWorker | undefined;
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
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      await dataSource.query(
        "INSERT INTO users (id, email, password_hash, display_name, role, status) VALUES (?, ?, ?, ?, 'USER', 'ACTIVE')",
        [
          ownerId,
          `m11-upload-${randomUUID()}@example.test`,
          'not-a-real-credential',
          'M11 upload verifier',
        ],
      );
      await dataSource.query(
        "INSERT INTO flight_plans (id, owner_id, user_drone_id, battery_id, name, status, scheduled_at, reserve_percent) VALUES (?, ?, 1, 1, 'M11 upload verifier plan', 'DRAFT', NOW(3), 20)",
        [planId, ownerId],
      );
    } finally {
      await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
    }

    const config = new ConfigService({
      flightLogCsv: { maxFileBytes: 1_048_576 },
      objectStorage,
    });
    const adapter = new S3FlightLogObjectStorage(config);
    tracking = new TrackingStorage(adapter);
    const sourceFiles = new FlightLogSourceFileStorageService(
      tracking,
      dataSource,
      new StructuredLoggerService(new CorrelationContextService()),
    );
    const uploadCorrelation = new CorrelationContextService();
    const uploads = new FlightLogCsvUploadService(
      config,
      dataSource,
      sourceFiles,
      new FlightLogSecurityProvenanceService(),
      uploadCorrelation,
    );
    const principal = { role: UserRole.USER, sessionId: `m11-${suffix}`, userId: ownerId };
    const content = csvAt(new Date());

    const accepted = await uploads.upload(
      principal,
      { flightPlanId: planId, schemaVersion: 'flight-log-csv-mvp-v1', title: 'Verifier upload' },
      {
        buffer: content,
        fieldname: 'file',
        mimetype: 'text/csv',
        originalname: 'verifier.csv',
        size: content.byteLength,
      },
    );
    assert.equal(accepted.scan.status, 'QUARANTINED');
    assert.equal(accepted.qualityStatus, 'INCOMPLETE');
    assert.equal(accepted.nextStep, 'SECURITY_SCAN_PENDING');
    const log = await dataSource
      .getRepository(FlightLog)
      .findOneByOrFail({ id: accepted.flightLogId });
    const source = await dataSource.getRepository(FlightLogSourceFile).findOneByOrFail({
      flightLogId: accepted.flightLogId,
    });
    assert.equal(log.sourceType, 'CSV_UPLOAD');
    assert.equal(source.storageStatus, 'QUARANTINED');
    assert.equal((await tracking.headOriginal(source.objectKey)).sizeBytes, content.byteLength);
    const trustedObjectKey = await tracking.copyToTrusted(source.objectKey, {
      checksum: source.sourceFileSha256,
      sizeBytes: Number(source.fileSizeBytes),
    });
    await dataSource.getRepository(FlightLogSourceFile).update(source.id, {
      scanStatus: FlightLogScanStatus.CLEAN,
      scanVerdict: 'CLEAN' as never,
      storageStatus: FlightLogSourceFileStorageStatus.TRUSTED,
      trustedObjectKey,
    });
    const correlationContext = new CorrelationContextService();
    const logger = new StructuredLoggerService(correlationContext);
    queue = new FlightLogProcessingQueueService(
      dataSource,
      { host: environment.REDIS_HOST, port: environment.REDIS_PORT },
      {
        prefix: `m11-runtime-verify-${suffix}`,
        workerConcurrency: 1,
        workerEnabled: true,
      },
      correlationContext,
      logger,
    );
    await queue.onModuleInit();
    worker = new FlightLogProcessingWorker(
      dataSource,
      queue,
      tracking,
      { workerConcurrency: 1, workerEnabled: true },
      logger,
    );
    worker.onModuleInit();
    await queue.enqueueUploadedLog(log.id, 'm11-runtime-verifier');
    await waitForProcessing(dataSource, log.id);

    const processedLog = await dataSource.getRepository(FlightLog).findOneByOrFail({ id: log.id });
    const processingRun = await dataSource
      .getRepository(FlightLogProcessingRun)
      .findOneByOrFail({ flightLogId: log.id });
    const samples = await dataSource.getRepository(FlightLogSample).find({
      where: { flightLogId: log.id },
      order: { sequence: 'ASC' },
    });
    const metrics = await dataSource.getRepository(PredictionMetric).find({
      where: { flightLogId: log.id },
      order: { metricCode: 'ASC' },
    });
    assert.equal(processingRun.status, FlightLogProcessingStatus.COMPLETED);
    assert.equal(processedLog.qualityStatus, FlightLogQualityStatus.INCOMPLETE);
    assert.equal(processedLog.qualityReasonCode, 'AWAITING_USER_CONFIRMATION');
    assert.equal(
      (processedLog.validationSummary.processing as Readonly<{ status: string }>).status,
      'COMPLETED',
    );
    assert.equal(samples.length, 2);
    assert.equal(samples[0]?.sequence, 0);
    assert.equal(samples[1]?.sequence, 1);
    assert.equal(Number(processedLog.actualDurationSeconds), 60);
    assert.equal(Number(processedLog.actualBatteryConsumedPercent), 1);
    assert.ok(Number(processedLog.actualDistanceMeters) > 0);
    assert.equal(metrics.length, 4);
    assert.equal(
      metrics.every((metric) => metric.metricStatus !== PredictionMetricStatus.FAILED),
      true,
    );
    assert.equal(
      metrics.every((metric) => metric.qualityEligible === false),
      true,
    );

    await queue.enqueueUploadedLog(log.id, 'm11-runtime-verifier');
    assert.equal(
      await dataSource.getRepository(FlightLogSample).countBy({ flightLogId: log.id }),
      2,
    );

    const logsBeforeRejectedInputs = await dataSource.getRepository(FlightLog).count();
    const keysBeforeRejectedInputs = new Set(tracking.keys);
    await assert.rejects(() =>
      uploads.upload(
        principal,
        { flightPlanId: planId, schemaVersion: 'flight-log-csv-mvp-v1' },
        {
          buffer: Buffer.from('MZ executable renamed as CSV'),
          fieldname: 'file',
          mimetype: 'text/csv',
          originalname: 'invalid.csv',
          size: 28,
        },
      ),
    );
    await assert.rejects(
      () =>
        uploads.upload(
          principal,
          { flightPlanId: (baseId + 999n).toString(), schemaVersion: 'flight-log-csv-mvp-v1' },
          {
            buffer: content,
            fieldname: 'file',
            mimetype: 'text/csv',
            originalname: 'foreign.csv',
            size: content.byteLength,
          },
        ),
      FlightLogPlanNotFoundException,
    );
    assert.equal(await dataSource.getRepository(FlightLog).count(), logsBeforeRejectedInputs);
    assert.deepEqual(tracking.keys, keysBeforeRejectedInputs);

    const failingSourceFiles = {
      cleanup: sourceFiles.cleanup.bind(sourceFiles),
      persistOriginal: (): Promise<never> => Promise.reject(new Error('forced metadata failure')),
      putOriginal: sourceFiles.putOriginal.bind(sourceFiles),
    } as unknown as FlightLogSourceFileStorageService;
    const failingUploads = new FlightLogCsvUploadService(
      config,
      dataSource,
      failingSourceFiles,
      new FlightLogSecurityProvenanceService(),
      uploadCorrelation,
    );
    await assert.rejects(() =>
      failingUploads.upload(
        principal,
        { flightPlanId: planId, schemaVersion: 'flight-log-csv-mvp-v1' },
        {
          buffer: content,
          fieldname: 'file',
          mimetype: 'text/csv',
          originalname: 'cleanup.csv',
          size: content.byteLength,
        },
      ),
    );
    assert.deepEqual(tracking.keys, keysBeforeRejectedInputs);
    process.stdout.write('M11 MySQL, Redis/BullMQ, MinIO, and processing validation passed.\n');
  } finally {
    await worker?.onApplicationShutdown();
    await queue?.onModuleDestroy();
    if (tracking !== undefined)
      for (const key of [...tracking.keys])
        await tracking.deleteUncommittedOriginal(key).catch(() => undefined);
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await admin.query(`DROP DATABASE \`${database}\``);
    await admin.end();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
