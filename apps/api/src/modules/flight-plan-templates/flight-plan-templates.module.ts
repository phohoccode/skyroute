import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FlightPlansModule } from '@api/modules/flight-plans/flight-plans.module';
import { GeocodingModule } from '@api/modules/geocoding/geocoding.module';

import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import { FlightPlanTemplateVersionWaypoint } from './entities/flight-plan-template-version-waypoint.entity';
import { SavedFlightPlanTemplate } from './entities/saved-flight-plan-template.entity';
import { FlightPlanTemplatesController } from './flight-plan-templates.controller';
import { FlightPlanTemplateLibraryService } from './flight-plan-template-library.service';
import { FlightPlanTemplateVersionService } from './flight-plan-template-version.service';
import { FlightPlanTemplatesService } from './flight-plan-templates.service';

@Module({
  imports: [
    FlightPlansModule,
    GeocodingModule,
    TypeOrmModule.forFeature([
      FlightPlanTemplate,
      FlightPlanTemplateVersion,
      FlightPlanTemplateVersionWaypoint,
      SavedFlightPlanTemplate,
    ]),
  ],
  controllers: [FlightPlanTemplatesController],
  providers: [
    FlightPlanTemplateLibraryService,
    FlightPlanTemplateVersionService,
    FlightPlanTemplatesService,
  ],
  exports: [FlightPlanTemplatesService],
})
export class FlightPlanTemplatesModule {}
