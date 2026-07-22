import { Module } from '@nestjs/common';

import { DatabaseHealthIndicator } from './database-health.indicator';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { RedisClientService } from './redis-client.service';
import { RedisHealthIndicator } from './redis-health.indicator';

@Module({
  controllers: [HealthController],
  providers: [HealthService, DatabaseHealthIndicator, RedisClientService, RedisHealthIndicator],
  exports: [HealthService, DatabaseHealthIndicator, RedisHealthIndicator],
})
export class HealthModule {}
