import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';

import {
  createFlightPlanSchema,
  type CreateFlightPlanDto,
  listFlightPlansSchema,
  type ListFlightPlansDto,
  type UpdateFlightPlanDto,
  updateFlightPlanSchema,
} from './dto/flight-plan.dto';
import { flightPlanIdSchema, type FlightPlanId } from './dto/flight-plan-id.dto';
import type { FlightPlanListResponse, FlightPlanResponse } from './dto/flight-plan.response';
import type { RouteCalculationResponse } from './dto/route-calculation.response';
import { FlightPlansService } from './flight-plans.service';

@Controller('flight-plans')
export class FlightPlansController {
  public constructor(private readonly flightPlans: FlightPlansService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createFlightPlanSchema)) input: CreateFlightPlanDto,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.create(principal, input);
  }

  @Get()
  public list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listFlightPlansSchema)) filter: ListFlightPlansDto,
  ): Promise<readonly FlightPlanListResponse[]> {
    return this.flightPlans.list(principal, filter);
  }

  @Get(':id')
  public getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.getById(principal, id);
  }

  @Get(':id/route-calculation')
  public getRouteCalculation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<RouteCalculationResponse> {
    return this.flightPlans.getRouteCalculation(principal, id);
  }

  @Patch(':id')
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
    @Body(new ZodValidationPipe(updateFlightPlanSchema)) input: UpdateFlightPlanDto,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.update(principal, id, input);
  }

  @Put(':id/waypoints')
  public replaceWaypoints(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
    @Body() input: unknown,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.replaceWaypoints(principal, id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  public archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.archive(principal, id);
  }

  @Post(':id/clone')
  @HttpCode(HttpStatus.CREATED)
  public clone(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.clone(principal, id);
  }
}
