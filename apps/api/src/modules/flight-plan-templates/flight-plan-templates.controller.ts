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
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';
import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';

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
  flightPlanTemplateMediaIdSchema,
  type FlightPlanTemplateMediaId,
  reorderFlightPlanTemplateMediaSchema,
  type ReorderFlightPlanTemplateMediaDto,
  setFlightPlanTemplateCoverSchema,
  type SetFlightPlanTemplateCoverDto,
  updateFlightPlanTemplateMediaSchema,
  type UpdateFlightPlanTemplateMediaDto,
  uploadFlightPlanTemplateMediaSchema,
  type UploadFlightPlanTemplateMediaDto,
  putFlightPlanTemplateRatingSchema,
  type PutFlightPlanTemplateRatingDto,
  listFlightPlanTemplateReviewsSchema,
  type ListFlightPlanTemplateReviewsDto,
} from './dto/flight-plan-template.dto';
import type {
  FlightPlanTemplateDetailResponse,
  FlightPlanTemplateListItemResponse,
  FlightPlanTemplateResponse,
  FlightPlanTemplateVersionListItemResponse,
  FlightPlanTemplateVersionResponse,
  SavedFlightPlanTemplateListItemResponse,
  UsedFlightPlanTemplateListItemResponse,
  FlightPlanTemplateMediaResponse,
  FlightPlanTemplateRatingMutationResponse,
  FlightPlanTemplateReviewListResponse,
} from './dto/flight-plan-template.response';
import { FlightPlanTemplateLibraryService } from './flight-plan-template-library.service';
import { FlightPlanTemplateVersionService } from './flight-plan-template-version.service';
import { FlightPlanTemplatesService } from './flight-plan-templates.service';
import {
  FlightPlanTemplateMediaService,
  type UploadedTemplateImage,
} from './flight-plan-template-media.service';
import { FlightPlanTemplateMediaReadService } from './flight-plan-template-media-read.service';
import { FlightPlanTemplateRatingService } from './flight-plan-template-rating.service';
import { FlightPlanTemplateReviewService } from './flight-plan-template-review.service';
import { FlightPlanTemplateReportService } from './flight-plan-template-report.service';
import {
  reportReviewSchema,
  reportTemplateSchema,
  templateReviewIdSchema,
  type ReportReviewDto,
  type ReportTemplateDto,
} from './dto/flight-plan-template-moderation.dto';
import type { FlightPlanTemplateReportCreatedResponse } from './dto/flight-plan-template-moderation.response';

@Controller('flight-plan-templates')
export class FlightPlanTemplatesController {
  public constructor(
    private readonly templates: FlightPlanTemplatesService,
    private readonly library: FlightPlanTemplateLibraryService,
    private readonly versions: FlightPlanTemplateVersionService,
    private readonly media: FlightPlanTemplateMediaService,
    private readonly mediaRead: FlightPlanTemplateMediaReadService,
    private readonly ratings: FlightPlanTemplateRatingService,
    private readonly reviews: FlightPlanTemplateReviewService,
    private readonly reports: FlightPlanTemplateReportService,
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
  public async list(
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
    const page = await this.templates.list(principal, filter);
    return { ...page, items: await this.mediaRead.enrichList(page.items) };
  }

  @Get('mine')
  public async listMine(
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
    const page = await this.templates.listMine(principal, filter);
    return { ...page, items: await this.mediaRead.enrichList(page.items) };
  }

  @Get('saved')
  public async listSaved(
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
    const page = await this.library.listSaved(principal, filter);
    return { ...page, items: await this.mediaRead.enrichList(page.items) };
  }

  @Get('used')
  public async listUsed(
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
    const page = await this.library.listUsed(principal, filter);
    return { ...page, items: await this.mediaRead.enrichUsed(page.items) };
  }

  @Get(':id')
  public async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateDetailResponse> {
    const detail = await this.mediaRead.enrichDetail(await this.templates.getById(principal, id));
    return this.ratings.enrichDetail(principal, detail);
  }

  @Get(':id/reviews')
  public listReviews(
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Query(new ZodValidationPipe(listFlightPlanTemplateReviewsSchema))
    filter: ListFlightPlanTemplateReviewsDto,
  ): Promise<FlightPlanTemplateReviewListResponse> {
    return this.reviews.list(id, filter);
  }

  @Post(':id/reports')
  @HttpCode(HttpStatus.CREATED)
  @SecurityRateLimit('TEMPLATE_REPORT')
  @UseGuards(SecurityRateLimitGuard)
  public reportTemplate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(reportTemplateSchema)) input: ReportTemplateDto,
  ): Promise<FlightPlanTemplateReportCreatedResponse> {
    return this.reports.reportTemplate(principal, id, input);
  }

  @Post(':id/reviews/:reviewId/reports')
  @HttpCode(HttpStatus.CREATED)
  @SecurityRateLimit('TEMPLATE_REPORT')
  @UseGuards(SecurityRateLimitGuard)
  public reportReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('reviewId', new ZodValidationPipe(templateReviewIdSchema)) reviewId: string,
    @Body(new ZodValidationPipe(reportReviewSchema)) input: ReportReviewDto,
  ): Promise<FlightPlanTemplateReportCreatedResponse> {
    return this.reports.reportReview(principal, id, reviewId, input);
  }

  @Post(':id/media')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'))
  public uploadMedia(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @UploadedFile() file: UploadedTemplateImage | undefined,
    @Body(new ZodValidationPipe(uploadFlightPlanTemplateMediaSchema))
    input: UploadFlightPlanTemplateMediaDto,
  ): Promise<FlightPlanTemplateMediaResponse> {
    return this.media.upload(principal, id, file, input);
  }

  @Patch(':id/media/:mediaId')
  public updateMedia(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('mediaId', new ZodValidationPipe(flightPlanTemplateMediaIdSchema))
    mediaId: FlightPlanTemplateMediaId,
    @Body(new ZodValidationPipe(updateFlightPlanTemplateMediaSchema))
    input: UpdateFlightPlanTemplateMediaDto,
  ): Promise<FlightPlanTemplateMediaResponse> {
    return this.media.update(principal, id, mediaId, input);
  }

  @Put(':id/cover')
  public setCover(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(setFlightPlanTemplateCoverSchema))
    input: SetFlightPlanTemplateCoverDto,
  ): Promise<FlightPlanTemplateMediaResponse> {
    return this.media.setCover(principal, id, input.mediaId);
  }

  @Put(':id/media/order')
  public reorderMedia(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(reorderFlightPlanTemplateMediaSchema))
    input: ReorderFlightPlanTemplateMediaDto,
  ): Promise<readonly FlightPlanTemplateMediaResponse[]> {
    return this.media.reorder(principal, id, input);
  }

  @Delete(':id/media/:mediaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  public async removeMedia(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Param('mediaId', new ZodValidationPipe(flightPlanTemplateMediaIdSchema))
    mediaId: FlightPlanTemplateMediaId,
  ): Promise<void> {
    await this.media.remove(principal, id, mediaId);
  }

  @Put(':id/save')
  public save(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<Readonly<{ saved: true }>> {
    return this.library.save(principal, id);
  }

  @Put(':id/rating')
  public putRating(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
    @Body(new ZodValidationPipe(putFlightPlanTemplateRatingSchema))
    input: PutFlightPlanTemplateRatingDto,
  ): Promise<FlightPlanTemplateRatingMutationResponse> {
    return this.ratings.put(principal, id, input);
  }

  @Delete(':id/rating')
  @HttpCode(HttpStatus.NO_CONTENT)
  public removeRating(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<void> {
    return this.ratings.remove(principal, id);
  }

  @Delete(':id/review')
  @HttpCode(HttpStatus.NO_CONTENT)
  public removeReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: FlightPlanTemplateId,
  ): Promise<void> {
    return this.reviews.remove(principal, id);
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
