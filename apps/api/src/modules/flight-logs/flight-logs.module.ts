import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { ObservabilityModule } from '@api/common/observability.module';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';

import { FlightLogsController } from './flight-logs.controller';
import { FlightLog } from './entities/flight-log.entity';
import { PredictionMetric } from './entities/prediction-metric.entity';
import { FlightLogSourceFile } from './entities/flight-log-source-file.entity';
import { FlightLogsService } from './flight-logs.service';
import { FLIGHT_LOG_OBJECT_STORAGE } from './storage/flight-log-object-storage';
import { FlightLogSourceFileStorageService } from './storage/flight-log-source-file-storage.service';
import { S3FlightLogObjectStorage } from './storage/s3-flight-log-object-storage.service';
import { FlightLogCsvUploadService } from './flight-log-csv-upload.service';
import { FlightLogProcessingQueueService } from './flight-log-processing-queue.service';
import { FlightLogProcessingRun } from './entities/flight-log-processing-run.entity';
import { FlightLogSample } from './entities/flight-log-sample.entity';
import { FlightLogProcessingWorker } from './flight-log-processing.worker';
import { FlightLogSecurityEvent } from './entities/flight-log-security-event.entity';
import { FlightLogScanQueueService } from './security/flight-log-scan-queue.service';
import { FlightLogScanWorker } from './security/flight-log-scan.worker';
import { FlightLogSecurityProvenanceService } from './security/flight-log-security-provenance.service';
import { FlightLogQuarantineCleanupService } from './security/flight-log-quarantine-cleanup.service';
import { DeterministicMalwareScanner } from './security/deterministic-malware-scanner.service';
import { ClamAvMalwareScanner } from './security/clamav-malware-scanner.service';
import { FLIGHT_LOG_MALWARE_SCANNER } from './security/malware-scanner';
import { flightLogMalwareScanConfig } from '@api/config/flight-log-malware-scan.config';

@Module({
  imports: [
    ObservabilityModule,
    SecurityRateLimitModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        limits: {
          fieldNameSize: 64,
          fieldSize: 4_096,
          fields: 5,
          fileSize:
            config.getOrThrow<Readonly<{ maxFileBytes: number }>>('flightLogCsv').maxFileBytes,
          files: 1,
          parts: 6,
        },
      }),
    }),
    TypeOrmModule.forFeature([
      FlightLog,
      PredictionMetric,
      FlightLogSourceFile,
      FlightPlan,
      FlightAnalysis,
      FlightLogProcessingRun,
      FlightLogSample,
      FlightLogSecurityEvent,
    ]),
  ],
  controllers: [FlightLogsController],
  providers: [
    FlightLogsService,
    FlightLogCsvUploadService,
    FlightLogProcessingQueueService,
    FlightLogProcessingWorker,
    FlightLogScanQueueService,
    FlightLogScanWorker,
    FlightLogSecurityProvenanceService,
    FlightLogQuarantineCleanupService,
    DeterministicMalwareScanner,
    ClamAvMalwareScanner,
    {
      provide: FLIGHT_LOG_MALWARE_SCANNER,
      inject: [
        flightLogMalwareScanConfig.KEY,
        DeterministicMalwareScanner,
        ClamAvMalwareScanner,
        StructuredLoggerService,
      ],
      useFactory: (
        config: Readonly<{ mode: 'CLAMAV' | 'DETERMINISTIC_TEST' }>,
        deterministic: DeterministicMalwareScanner,
        clamAv: ClamAvMalwareScanner,
        logger: StructuredLoggerService,
      ) => {
        if (config.mode === 'CLAMAV') {
          logger.log('Malware scanner initialized: ClamAV daemon', FlightLogsModule.name);
          return clamAv;
        }
        if (config.mode === 'DETERMINISTIC_TEST') {
          logger.warn(
            'Malware scanner initialized: deterministic test scanner; no live antivirus is active',
            FlightLogsModule.name,
          );
          return deterministic;
        }
        throw new Error('Unsupported malware scanner mode');
      },
    },
    FlightLogSourceFileStorageService,
    S3FlightLogObjectStorage,
    { provide: FLIGHT_LOG_OBJECT_STORAGE, useExisting: S3FlightLogObjectStorage },
  ],
  exports: [FLIGHT_LOG_MALWARE_SCANNER, FlightLogProcessingQueueService, FlightLogScanQueueService],
})
export class FlightLogsModule {}
