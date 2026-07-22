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
  UseGuards,
} from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';

import {
  createFlightPlanSchema,
  flightPlanReportQuerySchema,
  markFlightPlanReadySchema,
  type CreateFlightPlanDto,
  type FlightPlanReportQueryDto,
  listFlightPlansSchema,
  type ListFlightPlansDto,
  type MarkFlightPlanReadyDto,
  type UpdateFlightPlanDto,
  updateFlightPlanSchema,
} from './dto/flight-plan.dto';
import { flightPlanIdSchema, type FlightPlanId } from './dto/flight-plan-id.dto';
import type { FlightPlanListResponse, FlightPlanResponse } from './dto/flight-plan.response';
import type { RouteCalculationResponse } from './dto/route-calculation.response';
import type { FlightPlanReportResponse } from './dto/flight-plan-report.response';
import { FlightPlanReportService } from './flight-plan-report.service';
import { FlightPlansService } from './flight-plans.service';

@Controller('flight-plans')
export class FlightPlansController {
  public constructor(
    private readonly flightPlans: FlightPlansService,
    private readonly reports: FlightPlanReportService,
  ) {}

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
  ): Promise<
    Readonly<{
      items: readonly FlightPlanListResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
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
  @SecurityRateLimit('ANALYSIS_AUXILIARY')
  @UseGuards(SecurityRateLimitGuard)
  public getRouteCalculation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<RouteCalculationResponse> {
    return this.flightPlans.getRouteCalculation(principal, id);
  }

  @Get(':id/report')
  public getReport(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
    @Query(new ZodValidationPipe(flightPlanReportQuerySchema))
    query: FlightPlanReportQueryDto,
  ): Promise<FlightPlanReportResponse> {
    return this.reports.get(principal, id, query);
  }

  @Post(':id/ready')
  public markReady(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
    @Body(new ZodValidationPipe(markFlightPlanReadySchema))
    input: MarkFlightPlanReadyDto,
  ): Promise<FlightPlanResponse> {
    return this.flightPlans.markReady(principal, id, input);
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
