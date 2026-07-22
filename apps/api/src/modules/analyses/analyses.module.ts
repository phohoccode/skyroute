import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ObservabilityModule } from '@api/common/observability.module';
import { AnalysisEventsModule } from '@api/common/analysis-events/analysis-events.module';
import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';
import { FlightPlansModule } from '@api/modules/flight-plans/flight-plans.module';
import { RestrictedZonesModule } from '@api/modules/restricted-zones/restricted-zones.module';
import { WeatherModule } from '@api/modules/weather/weather.module';
import { TerrainModule } from '@api/modules/terrain/terrain.module';
import { BatteryEstimationModule } from '@api/modules/battery-estimation/battery-estimation.module';
import { SafetyRulesModule } from '@api/modules/safety-rules/safety-rules.module';

import { AnalysisController, AnalysisReadController } from './analysis.controller';
import { AnalysisEventsService } from './analysis-events.service';
import { AnalysisReadService } from './analysis-read.service';
import { AnalysisLifecycleService } from './analysis-lifecycle.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisSnapshotService } from './analysis-snapshot.service';
import { AnalysisSubmissionService } from './analysis-submission.service';
import { AnalysisWorkerService } from './analysis-worker.service';
import { RestrictedZoneAnalysisProviderService } from './restricted-zone-analysis-provider.service';
import { RestrictedZoneAnalysisReadService } from './restricted-zone-analysis-read.service';
import { AnalysisProviderSnapshot } from './entities/analysis-provider-snapshot.entity';
import { AnalysisSegment } from './entities/analysis-segment.entity';
import { AnalysisWeatherSnapshot } from './entities/analysis-weather-snapshot.entity';
import { AnalysisTerrainSample } from './entities/analysis-terrain-sample.entity';
import { FlightAnalysis } from './entities/flight-analysis.entity';
import { RiskFinding } from './entities/risk-finding.entity';

@Module({
  imports: [
    ObservabilityModule,
    AnalysisEventsModule,
    SecurityRateLimitModule,
    TypeOrmModule.forFeature([
      FlightAnalysis,
      AnalysisSegment,
      RiskFinding,
      AnalysisProviderSnapshot,
      AnalysisWeatherSnapshot,
      AnalysisTerrainSample,
    ]),
    FlightPlansModule,
    RestrictedZonesModule,
    WeatherModule,
    TerrainModule,
    BatteryEstimationModule,
    SafetyRulesModule,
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
    RestrictedZoneAnalysisProviderService,
    RestrictedZoneAnalysisReadService,
  ],
  exports: [AnalysisSnapshotService, AnalysisLifecycleService, AnalysisQueueService],
})
export class AnalysesModule {}
