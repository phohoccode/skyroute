import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';

import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { AdminReadOnlyOperation } from '@api/modules/audit/admin-read-only-operation.decorator';
import { AdminSensitiveAction } from '@api/modules/audit/admin-sensitive-action.decorator';
import { AuditAction } from '@api/modules/audit/entities/audit-log.enums';
import { UserRole } from '@api/modules/users/entities/user.enums';
import { SAFETY_FINDING_CATALOG } from '@api/modules/analyses/finding-code.catalog';

import {
  createSafetyRuleVersionSchema,
  listSafetyRulesQuerySchema,
  previewSafetyRuleDraftSchema,
  safetyRuleActionSchema,
  safetyRuleDraftSchema,
  updateSafetyRuleDraftSchema,
  type CreateSafetyRuleVersionDto,
  type ListSafetyRulesQuery,
  type PreviewSafetyRuleDraftDto,
  type SafetyRuleActionDto,
  type SafetyRuleDraftDto,
  type UpdateSafetyRuleDraftDto,
} from './admin-safety-rules.dto';
import { AdminSafetyRulesService } from './admin-safety-rules.service';
import { assertAdminId } from './admin-management.dto';

@Controller('admin/safety-rules')
@Roles(UserRole.ADMIN)
export class AdminSafetyRulesController {
  public constructor(private readonly safetyRules: AdminSafetyRulesService) {}

  @Get()
  public list(
    @Query(new ZodValidationPipe(listSafetyRulesQuerySchema)) query: ListSafetyRulesQuery,
  ) {
    return this.safetyRules.list(query);
  }

  @Get('finding-catalog')
  public findingCatalog() {
    return {
      items: SAFETY_FINDING_CATALOG,
      schemaVersion: 'safety-finding-catalog-v1',
    };
  }

  @Post()
  @AdminSensitiveAction(AuditAction.SAFETY_RULE_DRAFT_CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(safetyRuleDraftSchema)) body: SafetyRuleDraftDto,
  ) {
    return this.safetyRules.create(principal, body);
  }

  @Get(':id')
  public get(@Param('id') id: string) {
    return this.safetyRules.get(assertAdminId(id));
  }

  @Patch(':id')
  @AdminSensitiveAction(AuditAction.SAFETY_RULE_DRAFT_UPDATED)
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSafetyRuleDraftSchema)) body: UpdateSafetyRuleDraftDto,
  ) {
    return this.safetyRules.update(principal, assertAdminId(id), body);
  }

  @Post(':id/actions/preview')
  @AdminReadOnlyOperation()
  public preview(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(previewSafetyRuleDraftSchema)) body: PreviewSafetyRuleDraftDto,
  ) {
    return this.safetyRules.preview(assertAdminId(id), body);
  }

  @Post(':id/actions/publish')
  @AdminSensitiveAction(AuditAction.SAFETY_RULE_PUBLISHED)
  public publish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(safetyRuleActionSchema)) body: SafetyRuleActionDto,
  ) {
    return this.safetyRules.publish(principal, assertAdminId(id), body);
  }

  @Post(':id/actions/archive')
  @AdminSensitiveAction(AuditAction.SAFETY_RULE_ARCHIVED)
  public archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(safetyRuleActionSchema)) body: SafetyRuleActionDto,
  ) {
    return this.safetyRules.archive(principal, assertAdminId(id), body);
  }

  @Post(':id/actions/create-version')
  @AdminSensitiveAction(AuditAction.SAFETY_RULE_VERSION_CREATED)
  public createVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createSafetyRuleVersionSchema)) body: CreateSafetyRuleVersionDto,
  ) {
    return this.safetyRules.createVersion(principal, assertAdminId(id), body);
  }
}
