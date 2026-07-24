import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

import {
  Inject,
  Injectable,
  Optional,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import { DataSource } from 'typeorm';

import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { DeadLetterQueueService } from '@api/common/operations/dead-letter-queue.service';
import { jobBackoffStrategy, withJobTimeout } from '@api/common/operations/job-backoff';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import {
  FLIGHT_LOG_SCAN_JOB_NAME,
  FLIGHT_LOG_SCAN_QUEUE_NAME,
  flightLogMalwareScanConfig,
} from '@api/config/flight-log-malware-scan.config';

import {
  FlightLogScanStatus,
  FlightLogScanVerdict,
  FlightLogSecurityActorType,
  FlightLogSecurityEventType,
  FlightLogSourceFileStorageStatus,
} from '../entities/flight-log.enums';
import { FlightLogSourceFile } from '../entities/flight-log-source-file.entity';
import { FlightLogProcessingQueueService } from '../flight-log-processing-queue.service';
import {
  FLIGHT_LOG_OBJECT_STORAGE,
  type FlightLogObjectStorage,
} from '../storage/flight-log-object-storage';
import { objectKeyHash, type FlightLogScanJobPayload } from './flight-log-scan.contract';
import { FlightLogScanQueueService } from './flight-log-scan-queue.service';
import { FlightLogSecurityProvenanceService } from './flight-log-security-provenance.service';
import { FLIGHT_LOG_MALWARE_SCANNER, type MalwareScanner } from './malware-scanner';

type ClaimedScan = Readonly<{ source: FlightLogSourceFile; alreadyClean: boolean }>;

@Injectable()
export class FlightLogScanWorker implements OnModuleInit, OnApplicationShutdown {
  private worker: Worker<FlightLogScanJobPayload> | undefined;

  public constructor(
    private readonly dataSource: DataSource,
    private readonly queue: FlightLogScanQueueService,
    private readonly processingQueue: FlightLogProcessingQueueService,
    private readonly provenance: FlightLogSecurityProvenanceService,
    @Inject(FLIGHT_LOG_OBJECT_STORAGE) private readonly storage: FlightLogObjectStorage,
    @Inject(FLIGHT_LOG_MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Inject(flightLogMalwareScanConfig.KEY)
    private readonly config: ConfigType<typeof flightLogMalwareScanConfig>,
    private readonly logger: StructuredLoggerService,
    @Optional() private readonly correlationContext?: CorrelationContextService,
    @Optional() private readonly metrics?: OperationalMetricsService,
    @Optional() private readonly deadLetters?: DeadLetterQueueService,
  ) {}

  public onModuleInit(): void {
    if (!this.config.workerEnabled) return;
    this.worker = new Worker(
      FLIGHT_LOG_SCAN_QUEUE_NAME,
      (job) => {
        const execute = () => withJobTimeout(this.process(job), this.config.timeoutMs);
        return this.correlationContext === undefined
          ? execute()
          : this.correlationContext.run(
              job.data.correlationId ?? `flight-log-scan-job-${job.id ?? 'unknown'}`,
              execute,
            );
      },
      {
        connection: this.queue.getQueue().opts.connection,
        concurrency: this.config.workerConcurrency,
        prefix: this.queue.getQueue().opts.prefix,
        settings: { backoffStrategy: jobBackoffStrategy },
      },
    );
  }

  public async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  public async process(job: Job<FlightLogScanJobPayload>): Promise<void> {
    const startedAt = performance.now();
    const claimed = await this.claim(job.data);
    if (claimed === null) {
      this.metrics?.increment('jobs_idempotent_noop_total', {
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: 'terminal-state',
      });
      return;
    }
    if (claimed.alreadyClean) {
      this.metrics?.increment('jobs_idempotent_noop_total', {
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: 'already-clean',
      });
      await this.processingQueue.enqueueUploadedLog(
        claimed.source.flightLogId,
        job.data.correlationId,
      );
      return;
    }
    const source = claimed.source;
    this.metrics?.increment('jobs_started_total', {
      jobName: FLIGHT_LOG_SCAN_JOB_NAME,
      queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
      result: 'started',
    });
    try {
      const bytes = await this.readQuarantine(source);
      const actualHash = createHash('sha256').update(bytes).digest('hex');
      if (actualHash !== source.sourceFileSha256 || actualHash !== job.data.expectedSha256) {
        await this.completeFailure(
          source,
          job.data.correlationId,
          'UPLOAD_SOURCE_INTEGRITY_MISMATCH',
        );
        await this.recordTerminalFailure(job, 'UPLOAD_SOURCE_INTEGRITY_MISMATCH', false);
        return;
      }
      const result = await this.scanner.scan({
        contentType: source.contentType,
        expectedSha256: source.sourceFileSha256,
        sizeBytes: Number(source.fileSizeBytes),
        stream: Readable.from(bytes),
      });
      if (result.verdict === FlightLogScanVerdict.CLEAN) {
        await this.completeClean(source, result, job.data.correlationId);
        await this.processingQueue.enqueueUploadedLog(source.flightLogId, job.data.correlationId);
        await this.deleteQuarantineBestEffort(source);
      } else if (result.verdict === FlightLogScanVerdict.INFECTED) {
        await this.completeInfected(source, result, job.data.correlationId);
        await this.deleteQuarantineBestEffort(source);
      } else {
        await this.retryOrFail(source, result, job);
      }
      this.metrics?.increment('jobs_completed_total', {
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: result.verdict.toLowerCase(),
      });
      this.metrics?.observe('job_duration_ms', performance.now() - startedAt, {
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: result.verdict.toLowerCase(),
      });
      this.logger.log(
        'Flight Log security scan completed',
        {
          attempt: source.scanAttemptCount,
          correlationId: job.data.correlationId,
          durationMs: result.durationMs,
          flightLogId: source.flightLogId,
          jobId: job.id ?? null,
          provider: result.provider,
          sourceFileId: source.id,
          verdict: result.verdict,
        },
        FlightLogScanWorker.name,
      );
    } catch (error) {
      const current = await this.dataSource
        .getRepository(FlightLogSourceFile)
        .findOneBy({ id: source.id });
      if (current?.scanStatus === FlightLogScanStatus.CLEAN) throw error;
      const finalAttempt = source.scanAttemptCount >= this.config.maxAttempts;
      if (finalAttempt) {
        await this.completeFailure(source, job.data.correlationId, 'FLIGHT_LOG_SCAN_FAILED');
        await this.recordTerminalFailure(job, 'FLIGHT_LOG_SCAN_FAILED', true);
        return;
      }
      await this.markRetryPending(source.id, 'FLIGHT_LOG_SCAN_UNAVAILABLE');
      this.metrics?.increment('jobs_retried_total', {
        errorCategory: 'FLIGHT_LOG_SCAN_UNAVAILABLE',
        jobName: FLIGHT_LOG_SCAN_JOB_NAME,
        queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
        result: 'retry',
      });
      throw error;
    }
  }

  private async claim(payload: FlightLogScanJobPayload): Promise<ClaimedScan | null> {
    return this.dataSource.transaction(async (manager) => {
      const source = await manager
        .getRepository(FlightLogSourceFile)
        .createQueryBuilder('source')
        .setLock('pessimistic_write')
        .where('source.id = :sourceFileId', { sourceFileId: payload.sourceFileId })
        .getOne();
      if (
        source === null ||
        source.flightLogId !== payload.flightLogId ||
        source.ownerId !== payload.ownerId
      )
        return null;
      if (source.scanStatus === FlightLogScanStatus.INFECTED) return null;
      if (source.scanStatus === FlightLogScanStatus.CLEAN) return { alreadyClean: true, source };
      if (
        source.scanStatus === FlightLogScanStatus.LEGACY_TRUSTED ||
        source.quarantineObjectKey === null ||
        source.sourceFileSha256 !== payload.expectedSha256 ||
        objectKeyHash(source.quarantineObjectKey) !== payload.expectedObjectKeyHash ||
        source.scanAttemptCount >= this.config.maxAttempts
      )
        return null;
      source.scanStatus = FlightLogScanStatus.SCANNING;
      source.scanStartedAt = new Date();
      source.scanAttemptCount += 1;
      source.scanReasonCode = 'SECURITY_SCAN_IN_PROGRESS';
      return {
        alreadyClean: false,
        source: await manager.getRepository(FlightLogSourceFile).save(source),
      };
    });
  }

  private async readQuarantine(source: FlightLogSourceFile): Promise<Buffer> {
    if (source.quarantineObjectKey === null) throw new Error('FLIGHT_LOG_FILE_NOT_QUARANTINED');
    const expected = Number(source.fileSizeBytes);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of await this.storage.getOriginalStream(source.quarantineObjectKey)) {
      if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array))
        throw new Error('FLIGHT_LOG_SOURCE_STREAM_INVALID');
      const bytes = Buffer.from(chunk);
      total += bytes.byteLength;
      if (total > expected) throw new Error('UPLOAD_SOURCE_INTEGRITY_MISMATCH');
      chunks.push(bytes);
    }
    if (total !== expected) throw new Error('UPLOAD_SOURCE_INTEGRITY_MISMATCH');
    return Buffer.concat(chunks, total);
  }

  private async completeClean(
    source: FlightLogSourceFile,
    result: Awaited<ReturnType<MalwareScanner['scan']>>,
    correlationId: string | null,
  ): Promise<void> {
    if (source.quarantineObjectKey === null) throw new Error('FLIGHT_LOG_FILE_NOT_QUARANTINED');
    const trustedObjectKey = await this.storage.copyToTrusted(source.quarantineObjectKey, {
      checksum: source.sourceFileSha256,
      sizeBytes: Number(source.fileSizeBytes),
    });
    await this.dataSource.transaction(async (manager) => {
      const current = await manager
        .getRepository(FlightLogSourceFile)
        .createQueryBuilder('source')
        .setLock('pessimistic_write')
        .where('source.id = :id', { id: source.id })
        .getOneOrFail();
      if (current.scanStatus === FlightLogScanStatus.CLEAN) return;
      const fromStatus = current.scanStatus;
      Object.assign(current, {
        promotedAt: new Date(),
        scanCompletedAt: new Date(),
        scanEngineVersion: result.engineVersion,
        scanProvider: result.provider,
        scanReasonCode: result.reasonCode,
        scanResultHash: result.resultHash,
        scanSignatureVersion: result.signatureVersion,
        scanStatus: FlightLogScanStatus.CLEAN,
        scanVerdict: result.verdict,
        storageStatus: FlightLogSourceFileStorageStatus.TRUSTED,
        trustedObjectKey,
      });
      await manager.getRepository(FlightLogSourceFile).save(current);
      const summary = this.eventSummary(current, result.threatCode);
      await this.provenance.record(manager, {
        actorType: FlightLogSecurityActorType.SYSTEM,
        actorUserId: null,
        correlationId,
        eventType: FlightLogSecurityEventType.SCAN_CLEAN,
        fromStatus,
        source: current,
        summary,
        toStatus: FlightLogScanStatus.CLEAN,
      });
      await this.provenance.record(manager, {
        actorType: FlightLogSecurityActorType.SYSTEM,
        actorUserId: null,
        correlationId,
        eventType: FlightLogSecurityEventType.FILE_PROMOTED,
        fromStatus: FlightLogScanStatus.CLEAN,
        source: current,
        summary,
        toStatus: FlightLogScanStatus.CLEAN,
      });
    });
  }

  private async completeInfected(
    source: FlightLogSourceFile,
    result: Awaited<ReturnType<MalwareScanner['scan']>>,
    correlationId: string | null,
  ): Promise<void> {
    if (source.quarantineObjectKey === null) throw new Error('FLIGHT_LOG_FILE_NOT_QUARANTINED');
    const rejectedObjectKey = await this.storage.copyToRejected(source.quarantineObjectKey, {
      checksum: source.sourceFileSha256,
      sizeBytes: Number(source.fileSizeBytes),
    });
    await this.dataSource.transaction(async (manager) => {
      const current = await manager
        .getRepository(FlightLogSourceFile)
        .findOneByOrFail({ id: source.id });
      const fromStatus = current.scanStatus;
      Object.assign(current, {
        rejectedObjectKey,
        scanCompletedAt: new Date(),
        scanEngineVersion: result.engineVersion,
        scanProvider: result.provider,
        scanReasonCode: 'FLIGHT_LOG_MALWARE_DETECTED',
        scanResultHash: result.resultHash,
        scanSignatureVersion: result.signatureVersion,
        scanStatus: FlightLogScanStatus.INFECTED,
        scanVerdict: result.verdict,
        storageStatus: FlightLogSourceFileStorageStatus.REJECTED,
      });
      await manager.getRepository(FlightLogSourceFile).save(current);
      await this.provenance.record(manager, {
        actorType: FlightLogSecurityActorType.SYSTEM,
        actorUserId: null,
        correlationId,
        eventType: FlightLogSecurityEventType.SCAN_INFECTED,
        fromStatus,
        source: current,
        summary: this.eventSummary(current, result.threatCode),
        toStatus: FlightLogScanStatus.INFECTED,
      });
    });
  }

  private async retryOrFail(
    source: FlightLogSourceFile,
    result: Awaited<ReturnType<MalwareScanner['scan']>>,
    job: Job<FlightLogScanJobPayload>,
  ): Promise<void> {
    if (source.scanAttemptCount >= this.config.maxAttempts) {
      await this.completeFailure(source, job.data.correlationId, result.reasonCode, result);
      await this.recordTerminalFailure(job, result.reasonCode, true);
      return;
    }
    await this.markRetryPending(source.id, result.reasonCode, result);
    this.metrics?.increment('jobs_retried_total', {
      errorCategory: result.reasonCode,
      jobName: FLIGHT_LOG_SCAN_JOB_NAME,
      queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
      result: 'retry',
    });
    throw new Error('FLIGHT_LOG_SCAN_RETRYABLE');
  }

  private async recordTerminalFailure(
    job: Job<FlightLogScanJobPayload>,
    errorCode: string,
    replayable: boolean,
  ): Promise<void> {
    await this.deadLetters?.record({
      correlationId: job.data.correlationId,
      errorCode,
      failedAt: new Date().toISOString(),
      jobName: FLIGHT_LOG_SCAN_JOB_NAME,
      queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
      replayable,
      sourceJobId: String(job.id ?? job.data.sourceFileId),
    });
    this.metrics?.increment('jobs_failed_total', {
      errorCategory: errorCode,
      jobName: FLIGHT_LOG_SCAN_JOB_NAME,
      queue: FLIGHT_LOG_SCAN_QUEUE_NAME,
      result: 'exhausted',
    });
  }

  private async markRetryPending(
    sourceFileId: string,
    reasonCode: string,
    result?: Awaited<ReturnType<MalwareScanner['scan']>>,
  ): Promise<void> {
    await this.dataSource.getRepository(FlightLogSourceFile).update(sourceFileId, {
      scanEngineVersion: result?.engineVersion ?? null,
      scanProvider: result?.provider ?? null,
      scanReasonCode: reasonCode,
      scanResultHash: result?.resultHash ?? null,
      scanSignatureVersion: result?.signatureVersion ?? null,
      scanStatus: FlightLogScanStatus.SCAN_QUEUED,
      scanVerdict: result?.verdict ?? FlightLogScanVerdict.ERROR,
    });
  }

  private async completeFailure(
    source: FlightLogSourceFile,
    correlationId: string | null,
    reasonCode: string,
    result?: Awaited<ReturnType<MalwareScanner['scan']>>,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const current = await manager
        .getRepository(FlightLogSourceFile)
        .findOneByOrFail({ id: source.id });
      const fromStatus = current.scanStatus;
      Object.assign(current, {
        scanCompletedAt: new Date(),
        scanEngineVersion: result?.engineVersion ?? null,
        scanProvider: result?.provider ?? null,
        scanReasonCode: reasonCode,
        scanResultHash: result?.resultHash ?? null,
        scanSignatureVersion: result?.signatureVersion ?? null,
        scanStatus: FlightLogScanStatus.SCAN_FAILED,
        scanVerdict: result?.verdict ?? FlightLogScanVerdict.ERROR,
      });
      await manager.getRepository(FlightLogSourceFile).save(current);
      await this.provenance.record(manager, {
        actorType: FlightLogSecurityActorType.SYSTEM,
        actorUserId: null,
        correlationId,
        eventType: FlightLogSecurityEventType.SCAN_FAILED,
        fromStatus,
        source: current,
        summary: this.eventSummary(current, null),
        toStatus: FlightLogScanStatus.SCAN_FAILED,
      });
    });
  }

  private eventSummary(source: FlightLogSourceFile, threatCode: string | null) {
    return {
      attemptCount: source.scanAttemptCount,
      checksum: source.sourceFileSha256,
      engineVersion: source.scanEngineVersion,
      fileSizeBytes: source.fileSizeBytes,
      provider: source.scanProvider,
      reasonCode: source.scanReasonCode,
      resultHash: source.scanResultHash,
      signatureVersion: source.scanSignatureVersion,
      threatCode,
      trustedObjectKeyHash:
        source.trustedObjectKey === null ? null : objectKeyHash(source.trustedObjectKey),
    } as const;
  }

  private async deleteQuarantineBestEffort(source: FlightLogSourceFile): Promise<void> {
    if (source.quarantineObjectKey === null) return;
    try {
      await this.storage.deleteUncommittedOriginal(source.quarantineObjectKey);
    } catch {
      this.logger.warn(
        'Flight Log quarantine cleanup deferred',
        { objectKeyHash: objectKeyHash(source.quarantineObjectKey), sourceFileId: source.id },
        FlightLogScanWorker.name,
      );
    }
  }
}
