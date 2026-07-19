import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FlightPlan } from './entities/flight-plan.entity';
import { Waypoint } from './entities/waypoint.entity';
import { FlightPlansController } from './flight-plans.controller';
import { FlightPlansService } from './flight-plans.service';
import { FlightPlanStateTransitionService } from './flight-plan-state-transition.service';
import { RouteCalculationService } from './route-calculation.service';

@Module({
  imports: [TypeOrmModule.forFeature([FlightPlan, Waypoint])],
  controllers: [FlightPlansController],
  providers: [FlightPlansService, FlightPlanStateTransitionService, RouteCalculationService],
  exports: [FlightPlansService, FlightPlanStateTransitionService],
})
export class FlightPlansModule {}
