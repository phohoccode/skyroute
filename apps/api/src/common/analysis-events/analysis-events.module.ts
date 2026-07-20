import { Module } from '@nestjs/common';

import { ObservabilityModule } from '@api/common/observability.module';

import { AnalysisEventBusService } from './analysis-event-bus.service';

@Module({
  imports: [ObservabilityModule],
  providers: [AnalysisEventBusService],
  exports: [AnalysisEventBusService],
})
export class AnalysisEventsModule {}
