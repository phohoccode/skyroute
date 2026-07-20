import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ObservabilityModule } from '@api/common/observability.module';
import { AnalysisEventsModule } from '@api/common/analysis-events/analysis-events.module';
import { FlightPlansModule } from '@api/modules/flight-plans/flight-plans.module';

import { AnalysisController, AnalysisReadController } from './analysis.controller';
import { AnalysisEventsService } from './analysis-events.service';
import { AnalysisReadService } from './analysis-read.service';
import { AnalysisLifecycleService } from './analysis-lifecycle.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisSnapshotService } from './analysis-snapshot.service';
import { AnalysisSubmissionService } from './analysis-submission.service';
import { AnalysisWorkerService } from './analysis-worker.service';
import { AnalysisProviderSnapshot } from './entities/analysis-provider-snapshot.entity';
import { AnalysisSegment } from './entities/analysis-segment.entity';
import { FlightAnalysis } from './entities/flight-analysis.entity';
import { RiskFinding } from './entities/risk-finding.entity';

@Module({
  imports: [
    ObservabilityModule,
    AnalysisEventsModule,
    TypeOrmModule.forFeature([
      FlightAnalysis,
      AnalysisSegment,
      RiskFinding,
      AnalysisProviderSnapshot,
    ]),
    FlightPlansModule,
  ],
  controllers: [AnalysisController, AnalysisReadController],
  providers: [
    AnalysisSnapshotService,
    AnalysisLifecycleService,
    AnalysisQueueService,
    AnalysisSubmissionService,
    AnalysisWorkerService,
    AnalysisReadService,
    AnalysisEventsService,
  ],
  exports: [AnalysisSnapshotService, AnalysisLifecycleService, AnalysisQueueService],
})
export class AnalysesModule {}
