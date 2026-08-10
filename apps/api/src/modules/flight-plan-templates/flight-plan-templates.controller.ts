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
  Query,
} from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';

import {
  createFlightPlanTemplateSchema,
  type CreateFlightPlanTemplateDto,
  discoverFlightPlanTemplatesSchema,
  type DiscoverFlightPlanTemplatesDto,
  flightPlanTemplateIdSchema,
  type FlightPlanTemplateId,
  listFlightPlanTemplatesSchema,
  type ListFlightPlanTemplatesDto,
  updateFlightPlanTemplateSchema,
  type UpdateFlightPlanTemplateDto,
  useFlightPlanTemplateSchema,
  type UseFlightPlanTemplateDto,
} from './dto/flight-plan-template.dto';
import type {
  FlightPlanTemplateListItemResponse,
  FlightPlanTemplateResponse,
} from './dto/flight-plan-template.response';
import { FlightPlanTemplatesService } from './flight-plan-templates.service';

@Controller('flight-plan-templates')
export class FlightPlanTemplatesController {
  public constructor(private readonly templates: FlightPlanTemplatesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createFlightPlanTemplateSchema))
    input: CreateFlightPlanTemplateDto,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.create(principal, input);
  }

  @Get()
  public list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(discoverFlightPlanTemplatesSchema))
    filter: DiscoverFlightPlanTemplatesDto,
  ): Promise<
    Readonly<{
      items: readonly FlightPlanTemplateListItemResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.templates.list(principal, filter);
  }

  @Get('mine')
  public listMine(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listFlightPlanTemplatesSchema))
    filter: ListFlightPlanTemplatesDto,
  ): Promise<
    Readonly<{
      items: readonly FlightPlanTemplateListItemResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.templates.listMine(principal, filter);
  }

  @Get(':id')
  public getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.getById(principal, id);
  }

  @Patch(':id')
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(updateFlightPlanTemplateSchema))
    input: UpdateFlightPlanTemplateDto,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.update(principal, id, input);
  }

  @Post(':id/publish')
  public publish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.publish(principal, id);
  }

  @Post(':id/unpublish')
  public unpublish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.unpublish(principal, id);
  }

  @Post(':id/archive')
  public archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.archive(principal, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  public async delete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<void> {
    await this.templates.delete(principal, id);
  }

  @Post(':id/use')
  @HttpCode(HttpStatus.CREATED)
  public use(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(useFlightPlanTemplateSchema)) input: UseFlightPlanTemplateDto,
  ): Promise<FlightPlanResponse> {
    return this.templates.use(principal, id, input);
  }
}
