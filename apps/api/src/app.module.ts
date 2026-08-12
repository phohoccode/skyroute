import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { SecurityHeadersMiddleware } from '@api/common/http/security-headers.middleware';
import { AuthorizationModule } from '@api/common/auth/authorization.module';
import { ObservabilityModule } from '@api/common/observability.module';
import { appConfig } from '@api/config/app.config';
import { analysisQueueConfig } from '@api/config/analysis-queue.config';
import { authRateLimitConfig } from '@api/config/auth-rate-limit.config';
import { environmentFilePaths, validateEnvironment } from '@api/config/environment';
import { healthConfig } from '@api/config/health.config';
import { geocodingConfig } from '@api/config/geocoding.config';
import { flightLogCsvConfig } from '@api/config/flight-log-csv.config';
import { flightLogProcessingConfig } from '@api/config/flight-log-processing.config';
import { flightLogMalwareScanConfig } from '@api/config/flight-log-malware-scan.config';
import { jwtConfig } from '@api/config/jwt.config';
import { objectStorageConfig } from '@api/config/object-storage.config';
import { passwordHashConfig } from '@api/config/password-hash.config';
import { redisConfig } from '@api/config/redis.config';
import { restrictedZoneAnalysisConfig } from '@api/config/restricted-zone-analysis.config';
import { runtimeOperationsConfig } from '@api/config/runtime-operations.config';
import { securityRateLimitConfig } from '@api/config/security-rate-limit.config';
import { weatherConfig } from '@api/config/weather.config';
import { terrainConfig } from '@api/config/terrain.config';
import { templateMediaConfig } from '@api/config/template-media.config';
import { databaseConfig } from '@api/database/database.config';
import { AuthModule } from '@api/modules/auth/auth.module';
import { AnalysesModule } from '@api/modules/analyses/analyses.module';
import { DroneCatalogModule } from '@api/modules/drone-catalog/drone-catalog.module';
import { FlightPlansModule } from '@api/modules/flight-plans/flight-plans.module';
import { FlightPlanTemplatesModule } from '@api/modules/flight-plan-templates/flight-plan-templates.module';
import { FlightLogsModule } from '@api/modules/flight-logs/flight-logs.module';
import { HealthModule } from '@api/modules/health/health.module';
import { RestrictedZonesModule } from '@api/modules/restricted-zones/restricted-zones.module';
import { UserDronesModule } from '@api/modules/user-drones/user-drones.module';
import { WeatherModule } from '@api/modules/weather/weather.module';
import { TerrainModule } from '@api/modules/terrain/terrain.module';
import { AuditModule } from '@api/modules/audit/audit.module';
import { AdminModule } from '@api/modules/admin/admin.module';
import { DashboardModule } from '@api/modules/dashboard/dashboard.module';
import { OperationsModule } from '@api/common/operations/operations.module';
import { GeocodingModule } from '@api/modules/geocoding/geocoding.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      envFilePath: environmentFilePaths,
      isGlobal: true,
      load: [
        appConfig,
        analysisQueueConfig,
        authRateLimitConfig,
        geocodingConfig,
        healthConfig,
        flightLogCsvConfig,
        flightLogProcessingConfig,
        flightLogMalwareScanConfig,
        redisConfig,
        restrictedZoneAnalysisConfig,
        runtimeOperationsConfig,
        securityRateLimitConfig,
        weatherConfig,
        terrainConfig,
        templateMediaConfig,
        objectStorageConfig,
        passwordHashConfig,
        jwtConfig,
      ],
      validate: validateEnvironment,
    }),
    ObservabilityModule,
    OperationsModule,
    TypeOrmModule.forRootAsync(databaseConfig.asProvider()),
    HealthModule,
    AuthModule,
    AuthorizationModule,
    DroneCatalogModule,
    UserDronesModule,
    FlightPlansModule,
    FlightPlanTemplatesModule,
    FlightLogsModule,
    AnalysesModule,
    RestrictedZonesModule,
    WeatherModule,
    TerrainModule,
    AuditModule,
    AdminModule,
    DashboardModule,
    GeocodingModule,
  ],
})
export class AppModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationIdMiddleware, SecurityHeadersMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
