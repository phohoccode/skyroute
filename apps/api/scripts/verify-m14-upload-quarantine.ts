import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

import { DeleteObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { hash } from 'bcryptjs';
import type { Job } from 'bullmq';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module';
import { configureApiApplication } from '../src/bootstrap';
import { environmentFilePaths, parseApplicationEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { FlightLogProcessingRun } from '../src/modules/flight-logs/entities/flight-log-processing-run.entity';
import { FlightLogSecurityEvent } from '../src/modules/flight-logs/entities/flight-log-security-event.entity';
import { FlightLogSourceFile } from '../src/modules/flight-logs/entities/flight-log-source-file.entity';
import {
  FlightLogProcessingStatus,
  FlightLogScanStatus,
  FlightLogSecurityActorType,
  FlightLogSecurityEventType,
} from '../src/modules/flight-logs/entities/flight-log.enums';
import type { FlightLogScanJobPayload } from '../src/modules/flight-logs/security/flight-log-scan.contract';
import { FlightLogScanQueueService } from '../src/modules/flight-logs/security/flight-log-scan-queue.service';
import { FlightLogScanWorker } from '../src/modules/flight-logs/security/flight-log-scan.worker';
import {
  FLIGHT_LOG_OBJECT_STORAGE,
  type FlightLogObjectStorage,
} from '../src/modules/flight-logs/storage/flight-log-object-storage';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});
process.env.OBJECT_STORAGE_ACCESS_KEY ||= process.env.MINIO_ROOT_USER ?? '';
process.env.OBJECT_STORAGE_SECRET_KEY ||= process.env.MINIO_ROOT_PASSWORD ?? '';

type Login = Readonly<{ accessToken: string }>;
type Upload = Readonly<{
  flightLogId: string;
  scan: Readonly<{ status: string }>;
  sourceFileId: string;
}>;
type Readiness = Readonly<{
  components: readonly Readonly<{ code: string; key: string; status: string }>[];
  status: string;
}>;

function apiPort(address: string | AddressInfo | null): number {
  if (address === null || typeof address === 'string') throw new Error('Expected API TCP address');
  return address.port;
}

function csv(): Buffer {
  const last = new Date(Date.now() - 60_000);
  const first = new Date(last.getTime() - 60_000);
  return Buffer.from(
    [
      'timestamp,latitude,longitude,altitude_m,battery_percent',
      `${first.toISOString()},10.7769,106.7009,20,90`,
      `${last.toISOString()},10.7770,106.7010,22,89`,
    ].join('\n'),
  );
}

async function login(baseUrl: string, email: string, password: string): Promise<Login> {
  const response = await fetch(`${baseUrl}/auth/login`, {
    body: JSON.stringify({ email, password }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  const raw = await response.text();
  assert.equal(response.status, 200, raw);
  return JSON.parse(raw) as Login;
}

async function upload(
  baseUrl: string,
  token: string,
  planId: string,
  bytes: Buffer,
  extra: Readonly<Record<string, string>> = {},
): Promise<Readonly<{ body: Upload; raw: string; status: number }>> {
  const form = new FormData();
  form.set('flightPlanId', planId);
  form.set('schemaVersion', 'flight-log-csv-mvp-v1');
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  form.set('file', new Blob([Uint8Array.from(bytes)], { type: 'text/csv' }), 'verifier.csv');
  const response = await fetch(`${baseUrl}/flight-logs/upload`, {
    body: form,
    headers: { authorization: `Bearer ${token}` },
    method: 'POST',
  });
  const raw = await response.text();
  return { body: JSON.parse(raw) as Upload, raw, status: response.status };
}

async function sourceJob(
  dataSource: DataSource,
  queue: FlightLogScanQueueService,
  sourceFileId: string,
): Promise<Readonly<{ job: Job<FlightLogScanJobPayload>; source: FlightLogSourceFile }>> {
  const source = await dataSource
    .getRepository(FlightLogSourceFile)
    .findOneByOrFail({ id: sourceFileId });
  const jobs = await queue.getQueue().getJobs(['waiting', 'delayed', 'failed']);
  const job = jobs.find((item) => item.data.sourceFileId === sourceFileId);
  assert.ok(job);
  assert.doesNotMatch(JSON.stringify(job.data), /fileContent|password|credential|secret/i);
  return { job, source };
}

async function waitForProcessing(dataSource: DataSource, flightLogId: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const run = await dataSource.getRepository(FlightLogProcessingRun).findOneBy({ flightLogId });
    if (run?.status === FlightLogProcessingStatus.COMPLETED) return;
    if (run?.status === FlightLogProcessingStatus.FAILED)
      throw new Error(`Processing failed: ${run.failureCode}`);
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
  }
  throw new Error('Processing timeout');
}

async function deletePrefix(client: S3Client, bucket: string, prefix: string): Promise<void> {
  const listed = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }));
  for (const object of listed.Contents ?? [])
    if (object.Key !== undefined)
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: object.Key }));
}

type ScenarioOptions = Readonly<{
  expectedProvider: 'CLAMAV' | 'DETERMINISTIC_TEST';
  expectUnavailable?: boolean;
  infectedContent: Buffer;
  mode: 'CLAMAV' | 'DETERMINISTIC_TEST';
  port?: number;
  verifyTimeout: boolean;
}>;

async function scenario(runNumber: number, options: ScenarioOptions): Promise<void> {
  const environment = parseApplicationEnvironment(process.env);
  const suffix = `${Date.now()}_${runNumber}_${randomUUID().slice(0, 8)}`;
  const database = `skyroute_m14_quarantine_${suffix.replaceAll('-', '')}`;
  const queuePrefix = `m14-quarantine-${suffix}`;
  const ownerId = (BigInt(Date.now()) * 1000n + BigInt(runNumber * 10)).toString();
  const otherId = (BigInt(ownerId) + 1n).toString();
  const planId = (BigInt(ownerId) + 2n).toString();
  const ownerEmail = `m14-owner-${suffix}@example.test`;
  const otherEmail = `m14-other-${suffix}@example.test`;
  const password = 'M14 verifier password 123!';
  const admin = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  const s3 = new S3Client({
    endpoint: environment.OBJECT_STORAGE_ENDPOINT,
    forcePathStyle: environment.OBJECT_STORAGE_FORCE_PATH_STYLE,
    region: environment.OBJECT_STORAGE_REGION,
    credentials: {
      accessKeyId: environment.OBJECT_STORAGE_ACCESS_KEY,
      secretAccessKey: environment.OBJECT_STORAGE_SECRET_KEY,
    },
  });
  const redis = new Redis({
    host: environment.REDIS_HOST,
    lazyConnect: true,
    maxRetriesPerRequest: null,
    port: environment.REDIS_PORT,
  });
  let dataSource: DataSource | undefined;
  let app: INestApplication | undefined;
  try {
    await admin.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    Object.assign(process.env, {
      ANALYSIS_QUEUE_PREFIX: queuePrefix,
      AUTH_RATE_LIMIT_KEY_PREFIX: `${queuePrefix}:auth-rate-limit`,
      DB_DATABASE: database,
      FLIGHT_LOG_MALWARE_SCANNER_MODE: options.mode,
      FLIGHT_LOG_PROCESSING_WORKER_ENABLED: 'true',
      ...(options.port === undefined ? {} : { FLIGHT_LOG_SCAN_PORT: String(options.port) }),
      FLIGHT_LOG_SCAN_WORKER_ENABLED: 'false',
      JWT_ACCESS_SECRET: 'm14-quarantine-verifier-secret-at-least-32-characters',
      SECURITY_RATE_LIMIT_KEY_PREFIX: `${queuePrefix}:security-rate-limit`,
    });
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    const passwordHash = await hash(password, 10);
    await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      await dataSource.query(
        "INSERT INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?,?,?,'USER','ACTIVE'),(?,?,?,?,'USER','ACTIVE')",
        [
          ownerId,
          ownerEmail,
          passwordHash,
          'M14 owner',
          otherId,
          otherEmail,
          passwordHash,
          'M14 other',
        ],
      );
      await dataSource.query(
        "INSERT INTO flight_plans (id,owner_id,user_drone_id,battery_id,name,status,scheduled_at,reserve_percent) VALUES (?,?,1,1,'M14 plan','DRAFT',NOW(3),20)",
        [planId, ownerId],
      );
    } finally {
      await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
    }
    app = await NestFactory.create(AppModule, { abortOnError: false, logger: false });
    configureApiApplication(app);
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as { address(): string | AddressInfo | null };
    const baseUrl = `http://127.0.0.1:${apiPort(server.address())}`;
    if (options.mode === 'CLAMAV') {
      const readinessResponse = await fetch(`${baseUrl}/health/ready`);
      const readiness = (await readinessResponse.json()) as Readiness;
      const scannerHealth = readiness.components.find((item) => item.key === 'MALWARE_SCANNER');
      assert.ok(scannerHealth);
      assert.equal(
        scannerHealth.code,
        options.expectUnavailable === true ? 'CLAMAV_UNREACHABLE' : 'CLAMAV_READY',
      );
      assert.equal(scannerHealth.status, options.expectUnavailable === true ? 'DOWN' : 'UP');
    }
    const owner = await login(baseUrl, ownerEmail, password);
    const other = await login(baseUrl, otherEmail, password);
    const queue = app.get(FlightLogScanQueueService);
    const worker = app.get(FlightLogScanWorker);
    const storage = app.get<FlightLogObjectStorage>(FLIGHT_LOG_OBJECT_STORAGE);

    const accepted = await upload(baseUrl, owner.accessToken, planId, csv());
    assert.equal(accepted.status, 202, accepted.raw);
    assert.equal(accepted.body.scan.status, 'QUARANTINED');
    const clean = await sourceJob(dataSource, queue, accepted.body.sourceFileId);
    assert.equal(clean.source.scanStatus, FlightLogScanStatus.SCAN_QUEUED);
    assert.equal(
      await dataSource
        .getRepository(FlightLogProcessingRun)
        .countBy({ flightLogId: accepted.body.flightLogId }),
      0,
    );
    assert.ok(clean.source.quarantineObjectKey);
    await storage.headOriginal(clean.source.quarantineObjectKey);
    assert.equal(clean.source.trustedObjectKey, null);
    if (options.expectUnavailable === true) {
      await assert.rejects(() => worker.process(clean.job));
      await assert.rejects(() => worker.process(clean.job));
      await worker.process(clean.job);
      const unavailable = await dataSource
        .getRepository(FlightLogSourceFile)
        .findOneByOrFail({ id: clean.source.id });
      assert.equal(unavailable.scanStatus, FlightLogScanStatus.SCAN_FAILED);
      assert.equal(unavailable.scanProvider, 'CLAMAV');
      assert.equal(unavailable.trustedObjectKey, null);
      assert.equal(
        await dataSource
          .getRepository(FlightLogProcessingRun)
          .countBy({ flightLogId: accepted.body.flightLogId }),
        0,
      );
      return;
    }
    await worker.process(clean.job);
    await waitForProcessing(dataSource, accepted.body.flightLogId);
    const promoted = await dataSource
      .getRepository(FlightLogSourceFile)
      .findOneByOrFail({ id: clean.source.id });
    assert.equal(promoted.scanStatus, FlightLogScanStatus.CLEAN);
    assert.equal(promoted.scanProvider, options.expectedProvider);
    if (options.expectedProvider === 'CLAMAV') {
      assert.notEqual(promoted.scanEngineVersion, 'deterministic-v1');
      assert.ok(promoted.scanEngineVersion);
      assert.ok(promoted.scanSignatureVersion);
    }
    assert.ok(promoted.trustedObjectKey);
    await storage.headOriginal(promoted.trustedObjectKey);

    const infected = await upload(baseUrl, owner.accessToken, planId, options.infectedContent);
    assert.equal(infected.status, 202, infected.raw);
    const infectedContext = await sourceJob(dataSource, queue, infected.body.sourceFileId);
    await worker.process(infectedContext.job);
    const rejected = await dataSource
      .getRepository(FlightLogSourceFile)
      .findOneByOrFail({ id: infected.body.sourceFileId });
    assert.equal(rejected.scanStatus, FlightLogScanStatus.INFECTED);
    assert.equal(rejected.scanProvider, options.expectedProvider);
    assert.equal(rejected.trustedObjectKey, null);
    assert.ok(rejected.rejectedObjectKey);
    assert.equal(
      await dataSource
        .getRepository(FlightLogProcessingRun)
        .countBy({ flightLogId: infected.body.flightLogId }),
      0,
    );
    const status = await fetch(`${baseUrl}/flight-logs/${infected.body.flightLogId}`, {
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    const statusRaw = await status.text();
    assert.equal(status.status, 200, statusRaw);
    assert.doesNotMatch(statusRaw, /quarantine\/|rejected\/|EICAR-STANDARD/);
    const foreign = await fetch(`${baseUrl}/flight-logs/${infected.body.flightLogId}`, {
      headers: { authorization: `Bearer ${other.accessToken}` },
    });
    assert.equal(foreign.status, 404);

    if (options.verifyTimeout) {
      const timeout = await upload(
        baseUrl,
        owner.accessToken,
        planId,
        Buffer.from('M14_SCAN_TIMEOUT'),
      );
      const timeoutContext = await sourceJob(dataSource, queue, timeout.body.sourceFileId);
      await assert.rejects(() => worker.process(timeoutContext.job));
      await assert.rejects(() => worker.process(timeoutContext.job));
      await worker.process(timeoutContext.job);
      const failed = await dataSource
        .getRepository(FlightLogSourceFile)
        .findOneByOrFail({ id: timeout.body.sourceFileId });
      assert.equal(failed.scanStatus, FlightLogScanStatus.SCAN_FAILED);
      assert.equal(
        await dataSource
          .getRepository(FlightLogProcessingRun)
          .countBy({ flightLogId: timeout.body.flightLogId }),
        0,
      );
    }

    const events = await dataSource.getRepository(FlightLogSecurityEvent).find();
    assert.ok(
      events.some((event) => event.eventType === FlightLogSecurityEventType.UPLOAD_QUARANTINED),
    );
    assert.ok(
      events.some(
        (event) =>
          event.eventType === FlightLogSecurityEventType.FILE_PROMOTED &&
          event.actorType === FlightLogSecurityActorType.SYSTEM,
      ),
    );
    assert.ok(
      events.some(
        (event) =>
          event.eventType === FlightLogSecurityEventType.SCAN_INFECTED &&
          event.actorUserId === null,
      ),
    );
    assert.doesNotMatch(JSON.stringify(events), /EICAR-STANDARD|Bearer\s/i);

    const massAssigned = await upload(baseUrl, owner.accessToken, planId, csv(), {
      scanStatus: 'CLEAN',
      trustedObjectKey: 'trusted/attacker.csv',
    });
    assert.equal(massAssigned.status, 400, massAssigned.raw);
  } finally {
    await app?.close();
    if (dataSource?.isInitialized) await dataSource.destroy();
    for (const prefix of ['quarantine', 'trusted', 'rejected'])
      await deletePrefix(s3, environment.OBJECT_STORAGE_BUCKET, `${prefix}/${ownerId}/`).catch(
        () => undefined,
      );
    s3.destroy();
    await redis.connect().catch(() => undefined);
    const keys = await redis.keys(`${queuePrefix}:*`).catch(() => [] as string[]);
    if (keys.length > 0) await redis.del(...keys);
    await redis.quit().catch(() => undefined);
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await admin.end();
  }
}

async function run(): Promise<void> {
  if (process.env.SKYROUTE_CLAMAV_INTEGRATION_CONFIRM === 'local-test') {
    const eicar = process.env.SKYROUTE_EICAR_TEST_PAYLOAD;
    assert.ok(eicar, 'SKYROUTE_EICAR_TEST_PAYLOAD is required for the opt-in local test');
    await scenario(1, {
      expectedProvider: 'CLAMAV',
      infectedContent: Buffer.from(eicar),
      mode: 'CLAMAV',
      verifyTimeout: false,
    });
    await scenario(2, {
      expectedProvider: 'CLAMAV',
      expectUnavailable: true,
      infectedContent: Buffer.alloc(0),
      mode: 'CLAMAV',
      port: 65_534,
      verifyTimeout: false,
    });
    process.stdout.write(
      'ClamAV integration verifier passed clean, infected, and unavailable scenarios.\n',
    );
    return;
  }
  const deterministic = {
    expectedProvider: 'DETERMINISTIC_TEST',
    infectedContent: Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE'),
    mode: 'DETERMINISTIC_TEST',
    verifyTimeout: true,
  } as const;
  await scenario(1, deterministic);
  await scenario(2, deterministic);
  process.stdout.write('M14.3 deterministic quarantine verifier passed twice.\n');
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
