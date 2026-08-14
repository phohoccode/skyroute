import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';

import { FlightPlansModule } from '@api/modules/flight-plans/flight-plans.module';
import { GeocodingModule } from '@api/modules/geocoding/geocoding.module';
import { AuditModule } from '@api/modules/audit/audit.module';

import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateMedia } from './entities/flight-plan-template-media.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import { FlightPlanTemplateVersionWaypoint } from './entities/flight-plan-template-version-waypoint.entity';
import { SavedFlightPlanTemplate } from './entities/saved-flight-plan-template.entity';
import { FlightPlanTemplateRating } from './entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from './entities/flight-plan-template-review.entity';
import { FlightPlanTemplateReport } from './entities/flight-plan-template-report.entity';
import { FlightPlanTemplatesController } from './flight-plan-templates.controller';
import { FlightPlanTemplateLibraryService } from './flight-plan-template-library.service';
import { FlightPlanTemplateVersionService } from './flight-plan-template-version.service';
import { FlightPlanTemplatesService } from './flight-plan-templates.service';
import { FlightPlanTemplateMediaService } from './flight-plan-template-media.service';
import { FlightPlanTemplateMediaReadService } from './flight-plan-template-media-read.service';
import { FlightPlanTemplateRatingService } from './flight-plan-template-rating.service';
import { FlightPlanTemplateReviewService } from './flight-plan-template-review.service';
import { FlightPlanTemplateReportService } from './flight-plan-template-report.service';
import { FlightPlanTemplateModerationService } from './flight-plan-template-moderation.service';
import { FlightPlanTemplateModerationController } from './flight-plan-template-moderation.controller';
import { TemplateImageProcessor } from './template-image-processor.service';
import { TemplateMediaStorageService } from './template-media-storage.service';
import type { TemplateMediaSettings } from '@api/config/template-media.config';

@Module({
  imports: [
    FlightPlansModule,
    AuditModule,
    GeocodingModule,
    SecurityRateLimitModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        limits: {
          fieldNameSize: 64,
          fieldSize: 4_096,
          fields: 2,
          fileSize: config.getOrThrow<TemplateMediaSettings>('templateMedia').maxFileBytes,
          files: 1,
          parts: 3,
        },
      }),
    }),
    TypeOrmModule.forFeature([
      FlightPlanTemplate,
      FlightPlanTemplateMedia,
      FlightPlanTemplateVersion,
      FlightPlanTemplateVersionWaypoint,
      FlightPlanTemplateRating,
      FlightPlanTemplateReview,
      FlightPlanTemplateReport,
      SavedFlightPlanTemplate,
    ]),
  ],
  controllers: [FlightPlanTemplatesController, FlightPlanTemplateModerationController],
  providers: [
    FlightPlanTemplateLibraryService,
    FlightPlanTemplateVersionService,
    FlightPlanTemplatesService,
    FlightPlanTemplateMediaService,
    FlightPlanTemplateMediaReadService,
    FlightPlanTemplateRatingService,
    FlightPlanTemplateReviewService,
    FlightPlanTemplateReportService,
    FlightPlanTemplateModerationService,
    TemplateImageProcessor,
    TemplateMediaStorageService,
  ],
  exports: [FlightPlanTemplatesService],
})
export class FlightPlanTemplatesModule {}
