import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FlightPlansModule } from '@api/modules/flight-plans/flight-plans.module';

import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateWaypoint } from './entities/flight-plan-template-waypoint.entity';
import { FlightPlanTemplatesController } from './flight-plan-templates.controller';
import { FlightPlanTemplatesService } from './flight-plan-templates.service';

@Module({
  imports: [
    FlightPlansModule,
    TypeOrmModule.forFeature([FlightPlanTemplate, FlightPlanTemplateWaypoint]),
  ],
  controllers: [FlightPlanTemplatesController],
  providers: [FlightPlanTemplatesService],
  exports: [FlightPlanTemplatesService],
})
export class FlightPlanTemplatesModule {}
