import { Global, Module } from '@nestjs/common';

import { DeadLetterQueueService } from './dead-letter-queue.service';
import { OperationalAlertService } from './operational-alert.service';
import { OperationalMetricsService } from './operational-metrics.service';
import { ProviderExecutionService } from './provider-execution.service';
import { RuntimeErrorTrackerService } from './runtime-error-tracker.service';

@Global()
@Module({
  providers: [
    OperationalMetricsService,
    RuntimeErrorTrackerService,
    OperationalAlertService,
    ProviderExecutionService,
    DeadLetterQueueService,
  ],
  exports: [
    OperationalMetricsService,
    RuntimeErrorTrackerService,
    OperationalAlertService,
    ProviderExecutionService,
    DeadLetterQueueService,
  ],
})
export class OperationsModule {}
