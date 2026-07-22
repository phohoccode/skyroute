import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AnalysisEventsModule } from '@api/common/analysis-events/analysis-events.module';
import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';

import { FlightPlan } from './entities/flight-plan.entity';
import { Waypoint } from './entities/waypoint.entity';
import { FlightPlansController } from './flight-plans.controller';
import { FlightPlansService } from './flight-plans.service';
import { FlightPlanStateTransitionService } from './flight-plan-state-transition.service';
import { RouteCalculationService } from './route-calculation.service';
import { ReadyEligibilityService } from './ready-eligibility.service';
import { FlightPlanReportService } from './flight-plan-report.service';

@Module({
  imports: [
    AnalysisEventsModule,
    SecurityRateLimitModule,
    TypeOrmModule.forFeature([FlightPlan, Waypoint]),
  ],
  controllers: [FlightPlansController],
  providers: [
    FlightPlansService,
    FlightPlanStateTransitionService,
    RouteCalculationService,
    ReadyEligibilityService,
    FlightPlanReportService,
  ],
  exports: [
    FlightPlansService,
    FlightPlanStateTransitionService,
    RouteCalculationService,
    ReadyEligibilityService,
    FlightPlanReportService,
  ],
})
export class FlightPlansModule {}
