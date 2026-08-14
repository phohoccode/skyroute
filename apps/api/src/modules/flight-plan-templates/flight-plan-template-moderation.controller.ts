import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { AdminSensitiveAction } from '@api/modules/audit/admin-sensitive-action.decorator';
import { AuditAction } from '@api/modules/audit/entities/audit-log.enums';
import { UserRole } from '@api/modules/users/entities/user.enums';

import {
  dismissReportSchema,
  listTemplateReportsSchema,
  moderationActionSchema,
  templateReportIdSchema,
  templateReviewIdSchema,
  type DismissReportDto,
  type ListTemplateReportsDto,
  type ModerationActionDto,
} from './dto/flight-plan-template-moderation.dto';
import { flightPlanTemplateIdSchema } from './dto/flight-plan-template.dto';
import { FlightPlanTemplateModerationService } from './flight-plan-template-moderation.service';

@Controller('admin/flight-plan-template-moderation')
@Roles(UserRole.ADMIN)
export class FlightPlanTemplateModerationController {
  public constructor(private readonly moderation: FlightPlanTemplateModerationService) {}

  @Get('reports')
  public list(
    @Query(new ZodValidationPipe(listTemplateReportsSchema)) query: ListTemplateReportsDto,
  ) {
    return this.moderation.list(query);
  }

  @Get('reports/:id')
  public getById(@Param('id', new ZodValidationPipe(templateReportIdSchema)) id: string) {
    return this.moderation.getById(id);
  }

  @Post('reports/:id/actions/dismiss')
  @AdminSensitiveAction(AuditAction.FLIGHT_PLAN_TEMPLATE_REPORT_DISMISSED)
  public dismiss(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(templateReportIdSchema)) id: string,
    @Body(new ZodValidationPipe(dismissReportSchema)) input: DismissReportDto,
  ) {
    return this.moderation.dismissReport(principal, id, input);
  }

  @Post('templates/:id/actions/hide')
  @AdminSensitiveAction(AuditAction.FLIGHT_PLAN_TEMPLATE_HIDDEN)
  public hideTemplate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema)) input: ModerationActionDto,
  ) {
    return this.moderation.hideTemplate(principal, id, input);
  }

  @Post('templates/:id/actions/restore')
  @AdminSensitiveAction(AuditAction.FLIGHT_PLAN_TEMPLATE_RESTORED)
  public restoreTemplate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanTemplateIdSchema)) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema)) input: ModerationActionDto,
  ) {
    return this.moderation.restoreTemplate(principal, id, input);
  }

  @Post('reviews/:id/actions/hide')
  @AdminSensitiveAction(AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_HIDDEN)
  public hideReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(templateReviewIdSchema)) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema)) input: ModerationActionDto,
  ) {
    return this.moderation.hideReview(principal, id, input);
  }

  @Post('reviews/:id/actions/restore')
  @AdminSensitiveAction(AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_RESTORED)
  public restoreReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(templateReviewIdSchema)) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema)) input: ModerationActionDto,
  ) {
    return this.moderation.restoreReview(principal, id, input);
  }

  @Post('reviews/:id/actions/remove')
  @AdminSensitiveAction(AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_REMOVED)
  public removeReview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(templateReviewIdSchema)) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema)) input: ModerationActionDto,
  ) {
    return this.moderation.removeReview(principal, id, input);
  }
}
