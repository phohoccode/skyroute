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
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';

import {
  createFlightPlanTemplateSchema,
  type CreateFlightPlanTemplateDto,
  createFlightPlanTemplateVersionSchema,
  type CreateFlightPlanTemplateVersionDto,
  discoverFlightPlanTemplatesSchema,
  type DiscoverFlightPlanTemplatesDto,
  flightPlanTemplateIdSchema,
  type FlightPlanTemplateId,
  flightPlanTemplateVersionIdSchema,
  type FlightPlanTemplateVersionId,
  flightPlanTemplateWaypointIdSchema,
  type FlightPlanTemplateWaypointId,
  listFlightPlanTemplatesSchema,
  type ListFlightPlanTemplatesDto,
  updateFlightPlanTemplateSchema,
  type UpdateFlightPlanTemplateDto,
  updateFlightPlanTemplateWaypointPoiSchema,
  type UpdateFlightPlanTemplateWaypointPoiDto,
  useFlightPlanTemplateSchema,
  type UseFlightPlanTemplateDto,
} from './dto/flight-plan-template.dto';
import type {
  FlightPlanTemplateListItemResponse,
  FlightPlanTemplateResponse,
  FlightPlanTemplateVersionListItemResponse,
  FlightPlanTemplateVersionResponse,
  SavedFlightPlanTemplateListItemResponse,
  UsedFlightPlanTemplateListItemResponse,
} from './dto/flight-plan-template.response';
import { FlightPlanTemplateLibraryService } from './flight-plan-template-library.service';
import { FlightPlanTemplateVersionService } from './flight-plan-template-version.service';
import { FlightPlanTemplatesService } from './flight-plan-templates.service';

@Controller('flight-plan-templates')
export class FlightPlanTemplatesController {
  public constructor(
    private readonly templates: FlightPlanTemplatesService,
    private readonly library: FlightPlanTemplateLibraryService,
    private readonly versions: FlightPlanTemplateVersionService,
  ) {}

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

  @Get('saved')
  public listSaved(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listFlightPlanTemplatesSchema))
    filter: ListFlightPlanTemplatesDto,
  ): Promise<
    Readonly<{
      items: readonly SavedFlightPlanTemplateListItemResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.library.listSaved(principal, filter);
  }

  @Get('used')
  public listUsed(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listFlightPlanTemplatesSchema))
    filter: ListFlightPlanTemplatesDto,
  ): Promise<
    Readonly<{
      items: readonly UsedFlightPlanTemplateListItemResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
    return this.library.listUsed(principal, filter);
  }

  @Get(':id')
  public getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.templates.getById(principal, id);
  }

  @Put(':id/save')
  public save(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<Readonly<{ saved: true }>> {
    return this.library.save(principal, id);
  }

  @Delete(':id/save')
  public unsave(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<Readonly<{ saved: false }>> {
    return this.library.unsave(principal, id);
  }

  @Post(':id/versions')
  @HttpCode(HttpStatus.CREATED)
  public createVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(createFlightPlanTemplateVersionSchema))
    input: CreateFlightPlanTemplateVersionDto,
  ): Promise<FlightPlanTemplateVersionResponse> {
    return this.versions.createPending(principal, id, input);
  }

  @Get(':id/versions')
  public listVersions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<readonly FlightPlanTemplateVersionListItemResponse[]> {
    return this.versions.list(principal, id);
  }

  @Get(':id/versions/:versionId')
  public getVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('versionId', new ZodValidationPipe(flightPlanTemplateVersionIdSchema))
    versionId: FlightPlanTemplateVersionId,
  ): Promise<FlightPlanTemplateVersionResponse> {
    return this.versions.getById(principal, id, versionId);
  }

  @Patch(':id/versions/:versionId/waypoints/:waypointId/poi')
  public updateVersionWaypointPoi(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('versionId', new ZodValidationPipe(flightPlanTemplateVersionIdSchema))
    versionId: FlightPlanTemplateVersionId,
    @Param('waypointId', new ZodValidationPipe(flightPlanTemplateWaypointIdSchema))
    waypointId: FlightPlanTemplateWaypointId,
    @Body(new ZodValidationPipe(updateFlightPlanTemplateWaypointPoiSchema))
    input: UpdateFlightPlanTemplateWaypointPoiDto,
  ): Promise<FlightPlanTemplateVersionResponse> {
    return this.versions.updateWaypointPoi(principal, id, versionId, waypointId, input);
  }

  @Post(':id/versions/:versionId/publish')
  public publishVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('versionId', new ZodValidationPipe(flightPlanTemplateVersionIdSchema))
    versionId: FlightPlanTemplateVersionId,
  ): Promise<FlightPlanTemplateVersionResponse> {
    return this.versions.publish(principal, id, versionId);
  }

  @Delete(':id/versions/:versionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  public async discardVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('versionId', new ZodValidationPipe(flightPlanTemplateVersionIdSchema))
    versionId: FlightPlanTemplateVersionId,
  ): Promise<void> {
    await this.versions.discard(principal, id, versionId);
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
