import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { ObservabilityModule } from '@api/common/observability.module';
import { appConfig } from '@api/config/app.config';
import { environmentFilePaths, validateEnvironment } from '@api/config/environment';
import { healthConfig } from '@api/config/health.config';
import { objectStorageConfig } from '@api/config/object-storage.config';
import { redisConfig } from '@api/config/redis.config';
import { databaseConfig } from '@api/database/database.config';
import { HealthModule } from '@api/modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      envFilePath: environmentFilePaths,
      isGlobal: true,
      load: [appConfig, healthConfig, redisConfig, objectStorageConfig],
      validate: validateEnvironment,
    }),
    ObservabilityModule,
    TypeOrmModule.forRootAsync(databaseConfig.asProvider()),
    HealthModule,
  ],
})
export class AppModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationIdMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
