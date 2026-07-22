import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightAnalysisStatus } from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';

import {
  FLIGHT_LOG_CSV_ALLOWED_MIME_TYPES,
  FLIGHT_LOG_CSV_SCHEMA_VERSION,
} from './flight-log-csv.contract';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { FlightLog } from './entities/flight-log.entity';
import {
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogScanStatus,
  FlightLogSecurityActorType,
  FlightLogSecurityEventType,
  FlightLogSourceFileStorageStatus,
  FlightLogSourceType,
  PredictionSelectionSource,
} from './entities/flight-log.enums';
import {
  FlightLogAnalysisNotFoundException,
  FlightLogAnalysisPlanMismatchException,
  FlightLogCsvSchemaUnsupportedException,
  FlightLogCsvValidationException,
  FlightLogPlanNotFoundException,
  FlightLogSourceIntegrityFailedException,
  FlightLogSourceStorageFailedException,
  FlightLogUploadCleanupFailedException,
  FlightLogUploadFilenameInvalidException,
  FlightLogUploadFileRequiredException,
  FlightLogUploadMimeUnsupportedException,
  FlightLogUploadPersistenceFailedException,
  FlightLogUploadTooLargeException,
} from './flight-log.exceptions';
import {
  FlightLogContentSniffError,
  sniffFlightLogCsvContent,
} from './security/flight-log-content-sniffer';
import { FlightLogSecurityProvenanceService } from './security/flight-log-security-provenance.service';
import { objectKeyHash } from './security/flight-log-scan.contract';
import {
  FlightLogStorageError,
  type PutOriginalInput,
  type StoredOriginal,
} from './storage/flight-log-object-storage';
import { FlightLogSourceFileStorageService } from './storage/flight-log-source-file-storage.service';

type UploadedCsvFile = Readonly<{
  buffer: Buffer;
  fieldname: string;
  mimetype: string;
  originalname: string;
  size: number;
}>;
type RawMultipartFields = Readonly<Record<string, unknown>>;
type PredictionReference = Readonly<{
  analysis: FlightAnalysis | null;
  snapshot: FlightLog['predictionSnapshot'];
  source: PredictionSelectionSource;
}>;

export type FlightLogCsvUploadResponse = Readonly<{
  analysisId: string | null;
  createdAt: Date;
  file: Readonly<{
    checksumAlgorithm: 'sha256';
    filename: string;
    sizeBytes: number;
  }>;
  flightLogId: string;
  flightPlanId: string;
  nextStep: 'SECURITY_SCAN_PENDING';
  predictionSelectionSource: PredictionSelectionSource;
  qualityStatus: FlightLogQualityStatus.INCOMPLETE;
  schemaVersion: typeof FLIGHT_LOG_CSV_SCHEMA_VERSION;
  sourceType: FlightLogSourceType.CSV_UPLOAD;
  sourceFileId: string;
  statusUrl: string;
  scan: Readonly<{ status: FlightLogScanStatus.QUARANTINED }>;
}>;

const numericIdPattern = /^[1-9]\d*$/;
const csvSchemaVersion = FLIGHT_LOG_CSV_SCHEMA_VERSION;
const allowedFields = new Set(['analysisId', 'flightPlanId', 'notes', 'schemaVersion', 'title']);

@Injectable()
export class FlightLogCsvUploadService {
  public constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly sourceFiles: FlightLogSourceFileStorageService,
    private readonly provenance: FlightLogSecurityProvenanceService,
    private readonly correlationContext: CorrelationContextService,
  ) {}

  public async upload(
    principal: AuthenticatedPrincipal,
    fields: RawMultipartFields,
    file: UploadedCsvFile | undefined,
  ): Promise<FlightLogCsvUploadResponse> {
    const input = this.parseInput(fields, file);
    const plan = await this.loadOwnedPlan(
      this.dataSource.manager,
      input.flightPlanId,
      principal.userId,
    );
    const reference = await this.resolveReference(
      this.dataSource.manager,
      plan,
      principal.userId,
      input.analysisId,
    );
    this.validateFile(input.file);
    let stored: StoredOriginal | undefined;
    let storageInput: PutOriginalInput | undefined;
    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const log = await manager.getRepository(FlightLog).save(
          manager.getRepository(FlightLog).create({
            actualBatteryConsumedPercent: null,
            actualBatteryEndPercent: null,
            actualBatteryStartPercent: null,
            actualDistanceMeters: null,
            actualDurationSeconds: null,
            analysisId: reference.analysis?.id ?? null,
            archivedAt: null,
            endedAt: null,
            flightPlanId: plan.id,
            notes: input.notes,
            originalFileReference: null,
            ownerId: principal.userId,
            predictionSelectionSource: reference.source,
            predictionSnapshot: reference.snapshot,
            qualityNotes: null,
            qualityReasonCode: 'SECURITY_SCAN_PENDING',
            qualitySource: FlightLogQualitySource.VALIDATOR,
            qualityStatus: FlightLogQualityStatus.INCOMPLETE,
            qualityUpdatedAt: new Date(),
            schemaVersion: 'flight-log-schema-mvp-v1',
            sourceType: FlightLogSourceType.CSV_UPLOAD,
            startedAt: new Date(),
            title: input.title,
            validationSummary: {
              scanStatus: FlightLogScanStatus.QUARANTINED,
              schemaVersion: csvSchemaVersion,
              status: 'SECURITY_SCAN_PENDING',
            },
          }),
        );
        storageInput = {
          content: input.file.buffer,
          contentType: input.file.mimetype,
          filename: input.file.originalname,
          flightLogId: log.id,
          ownerId: principal.userId,
          schemaVersion: csvSchemaVersion,
        };
        stored = await this.sourceFiles.putOriginal(storageInput);
        const source = await this.sourceFiles.persistOriginal(
          manager,
          storageInput,
          stored,
          FlightLogSourceFileStorageStatus.QUARANTINED,
        );
        await this.provenance.record(manager, {
          actorType: FlightLogSecurityActorType.USER,
          actorUserId: principal.userId,
          correlationId: this.correlationContext.getCorrelationId() ?? null,
          eventType: FlightLogSecurityEventType.UPLOAD_QUARANTINED,
          fromStatus: null,
          source,
          summary: {
            checksum: source.sourceFileSha256,
            contentType: source.contentType,
            fileSizeBytes: source.fileSizeBytes,
            filename: source.sanitizedFilename,
            objectKeyHash: objectKeyHash(source.quarantineObjectKey!),
            scanStatus: source.scanStatus,
          },
          toStatus: FlightLogScanStatus.QUARANTINED,
        });
        return { log, source };
      });
      return {
        analysisId: result.log.analysisId,
        createdAt: result.log.createdAt,
        file: {
          checksumAlgorithm: result.source.checksumAlgorithm as 'sha256',
          filename: result.source.sanitizedFilename,
          sizeBytes: Number(result.source.fileSizeBytes),
        },
        flightLogId: result.log.id,
        flightPlanId: result.log.flightPlanId,
        nextStep: 'SECURITY_SCAN_PENDING',
        predictionSelectionSource: result.log.predictionSelectionSource,
        qualityStatus: FlightLogQualityStatus.INCOMPLETE,
        schemaVersion: csvSchemaVersion,
        sourceType: FlightLogSourceType.CSV_UPLOAD,
        sourceFileId: result.source.id,
        statusUrl: `/flight-logs/${result.log.id}`,
        scan: { status: FlightLogScanStatus.QUARANTINED },
      };
    } catch (error) {
      if (stored !== undefined && storageInput !== undefined) {
        try {
          await this.sourceFiles.cleanup(storageInput, stored, error);
        } catch (cleanupError) {
          if (cleanupError instanceof FlightLogStorageError)
            throw new FlightLogUploadCleanupFailedException();
          throw cleanupError;
        }
      }
      this.throwMappedStorageError(error);
    }
  }

  private parseInput(
    fields: RawMultipartFields,
    file: UploadedCsvFile | undefined,
  ): Readonly<{
    analysisId: string | undefined;
    file: UploadedCsvFile;
    flightPlanId: string;
    notes: string | null;
    title: string;
  }> {
    if (file === undefined) throw new FlightLogUploadFileRequiredException();
    if (file.fieldname !== 'file') throw new FlightLogUploadFileRequiredException();
    for (const field of Object.keys(fields))
      if (!allowedFields.has(field))
        throw new FlightLogCsvValidationException(['CSV_MULTIPART_FIELD_INVALID'], 400);
    const flightPlanId = this.singleField(fields, 'flightPlanId', true);
    const analysisId = this.singleField(fields, 'analysisId', false);
    const title = this.singleField(fields, 'title', false);
    const notes = this.singleField(fields, 'notes', false);
    const schemaVersion = this.singleField(fields, 'schemaVersion', true);
    if (flightPlanId === undefined || !numericIdPattern.test(flightPlanId))
      throw new FlightLogCsvValidationException(['CSV_FLIGHT_PLAN_ID_INVALID'], 400);
    if (analysisId !== undefined && !numericIdPattern.test(analysisId))
      throw new FlightLogCsvValidationException(['CSV_ANALYSIS_ID_INVALID'], 400);
    if (schemaVersion === undefined || schemaVersion !== csvSchemaVersion)
      throw new FlightLogCsvSchemaUnsupportedException();
    if (title !== undefined && (title.trim().length === 0 || title.trim().length > 160))
      throw new FlightLogCsvValidationException(['CSV_TITLE_INVALID'], 400);
    if (notes !== undefined && notes.trim().length > 4_000)
      throw new FlightLogCsvValidationException(['CSV_NOTES_INVALID'], 400);
    this.validateFilename(file.originalname);
    return {
      analysisId,
      file,
      flightPlanId,
      notes: notes?.trim() ?? null,
      title: title?.trim() ?? 'CSV flight log',
    };
  }

  private singleField(
    fields: RawMultipartFields,
    name: string,
    required: boolean,
  ): string | undefined {
    const value = fields[name];
    if (value === undefined) {
      if (required)
        throw new FlightLogCsvValidationException([`CSV_${name.toUpperCase()}_REQUIRED`], 400);
      return undefined;
    }
    if (typeof value !== 'string' || value.trim().length === 0)
      throw new FlightLogCsvValidationException([`CSV_${name.toUpperCase()}_INVALID`], 400);
    return value.trim();
  }

  private validateFilename(filename: string): void {
    if (
      filename.length === 0 ||
      Buffer.byteLength(filename, 'utf8') > 255 ||
      /[\u0000-\u001F\u007F]/.test(filename) ||
      filename.includes('/') ||
      filename.includes('\\') ||
      !/^[^./\\][^\\/]*\.csv$/i.test(filename)
    )
      throw new FlightLogUploadFilenameInvalidException();
  }

  private validateFile(file: UploadedCsvFile): void {
    const maxBytes =
      this.config.getOrThrow<Readonly<{ maxFileBytes: number }>>('flightLogCsv').maxFileBytes;
    if (file.size > maxBytes || file.buffer.byteLength > maxBytes)
      throw new FlightLogUploadTooLargeException();
    if (!FLIGHT_LOG_CSV_ALLOWED_MIME_TYPES.includes(file.mimetype as never))
      throw new FlightLogUploadMimeUnsupportedException();
    try {
      sniffFlightLogCsvContent(file.buffer);
    } catch (error) {
      if (error instanceof FlightLogContentSniffError)
        throw new FlightLogCsvValidationException([error.code], 415);
      throw error;
    }
  }

  private async loadOwnedPlan(
    manager: EntityManager,
    id: string,
    ownerId: string,
  ): Promise<FlightPlan> {
    const plan = await manager
      .getRepository(FlightPlan)
      .createQueryBuilder('plan')
      .where('plan.id = :id', { id })
      .andWhere('plan.owner_id = :ownerId', { ownerId })
      .andWhere('plan.archived_at IS NULL')
      .getOne();
    if (plan === null) throw new FlightLogPlanNotFoundException();
    return plan;
  }

  private async resolveReference(
    manager: EntityManager,
    plan: FlightPlan,
    ownerId: string,
    requestedId: string | undefined,
  ): Promise<PredictionReference> {
    const analysisId = requestedId ?? plan.readyAnalysisId;
    if (analysisId === null || analysisId === undefined)
      return { analysis: null, snapshot: null, source: PredictionSelectionSource.NONE };
    const analysis = await manager
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .innerJoin('analysis.flightPlan', 'plan')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('plan.owner_id = :ownerId', { ownerId })
      .getOne();
    if (analysis === null) throw new FlightLogAnalysisNotFoundException();
    if (analysis.flightPlanId !== plan.id) throw new FlightLogAnalysisPlanMismatchException();
    if (analysis.status !== FlightAnalysisStatus.COMPLETED)
      throw new FlightLogAnalysisNotFoundException();
    const batteryEstimate = await manager.getRepository(AnalysisBatteryEstimate).findOne({
      where: { flightAnalysisId: analysis.id },
    });
    return {
      analysis,
      snapshot: {
        analysisCompletedAt: analysis.completedAt?.toISOString() ?? null,
        analysisId: analysis.id,
        batteryFormulaVersion: batteryEstimate?.formulaVersion ?? null,
        inputHash: analysis.inputHash,
        predictedBatteryConsumptionPercent:
          batteryEstimate?.expectedConsumptionFraction === null ||
          batteryEstimate?.expectedConsumptionFraction === undefined
            ? null
            : String(Number(batteryEstimate.expectedConsumptionFraction) * 100),
        predictedBatteryRemainingPercent:
          batteryEstimate?.expectedFinalRemainingFraction === null ||
          batteryEstimate?.expectedFinalRemainingFraction === undefined
            ? null
            : String(Number(batteryEstimate.expectedFinalRemainingFraction) * 100),
        predictedDistanceMeters: String(
          analysis.inputSnapshot.calculation.kpis.totalDistanceMeters,
        ),
        predictedDurationSeconds: String(
          analysis.inputSnapshot.calculation.kpis.totalMissionSeconds,
        ),
        routeVersion: analysis.routeVersion,
        ruleVersion: analysis.ruleVersion,
        version: 'flight-log-prediction-mvp-v1',
      },
      source:
        requestedId === undefined
          ? PredictionSelectionSource.READY_PROVENANCE
          : PredictionSelectionSource.EXPLICIT,
    };
  }

  private throwMappedStorageError(error: unknown): never {
    if (error instanceof FlightLogStorageError) {
      if (error.code === 'FLIGHT_LOG_STORAGE_CLEANUP_FAILED')
        throw new FlightLogUploadCleanupFailedException();
      if (error.code === 'FLIGHT_LOG_STORAGE_INTEGRITY_FAILED')
        throw new FlightLogSourceIntegrityFailedException();
      if (error.code === 'FLIGHT_LOG_STORAGE_METADATA_FAILED')
        throw new FlightLogUploadPersistenceFailedException();
      throw new FlightLogSourceStorageFailedException();
    }
    throw new FlightLogUploadPersistenceFailedException();
  }
}
