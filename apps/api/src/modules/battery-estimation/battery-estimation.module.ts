import { Module } from '@nestjs/common';

import { BatteryAnalysisPersistenceService } from './battery-analysis-persistence.service';
import { BatteryAnalysisReadService } from './battery-analysis-read.service';
import { BatteryEstimationService } from './battery-estimation.service';

@Module({
  exports: [
    BatteryAnalysisPersistenceService,
    BatteryAnalysisReadService,
    BatteryEstimationService,
  ],
  providers: [
    BatteryAnalysisPersistenceService,
    BatteryAnalysisReadService,
    BatteryEstimationService,
  ],
})
export class BatteryEstimationModule {}
