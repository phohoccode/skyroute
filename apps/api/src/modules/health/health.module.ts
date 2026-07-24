import { Module } from '@nestjs/common';

import { FlightLogsModule } from '@api/modules/flight-logs/flight-logs.module';

import { DatabaseHealthIndicator } from './database-health.indicator';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { RedisClientService } from './redis-client.service';
import { RedisHealthIndicator } from './redis-health.indicator';
import { MigrationHealthIndicator } from './migration-health.indicator';
import { ObjectStorageHealthIndicator } from './object-storage-health.indicator';
import { QueueHealthIndicator } from './queue-health.indicator';

@Module({
  imports: [FlightLogsModule],
  controllers: [HealthController],
  providers: [
    HealthService,
    DatabaseHealthIndicator,
    MigrationHealthIndicator,
    ObjectStorageHealthIndicator,
    QueueHealthIndicator,
    RedisClientService,
    RedisHealthIndicator,
  ],
  exports: [HealthService, DatabaseHealthIndicator, RedisHealthIndicator],
})
export class HealthModule {}
