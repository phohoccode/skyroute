import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { ObservabilityModule } from '@api/common/observability.module';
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
    ]),
  ],
  controllers: [FlightLogsController],
  providers: [
    FlightLogsService,
    FlightLogCsvUploadService,
    FlightLogProcessingQueueService,
    FlightLogProcessingWorker,
    FlightLogSourceFileStorageService,
    S3FlightLogObjectStorage,
    { provide: FLIGHT_LOG_OBJECT_STORAGE, useExisting: S3FlightLogObjectStorage },
  ],
})
export class FlightLogsModule {}
