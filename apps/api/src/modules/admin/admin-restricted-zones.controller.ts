import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';

import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';
import { AdminReadOnlyOperation } from '@api/modules/audit/admin-read-only-operation.decorator';
import { AdminSensitiveAction } from '@api/modules/audit/admin-sensitive-action.decorator';
import { AuditAction } from '@api/modules/audit/entities/audit-log.enums';
import { UserRole } from '@api/modules/users/entities/user.enums';

import {
  createRestrictedZoneVersionSchema,
  listRestrictedZonesQuerySchema,
  restrictedZoneActionSchema,
  restrictedZoneImportSchema,
  restrictedZoneInputSchema,
  updateRestrictedZoneSchema,
  type CreateRestrictedZoneVersionDto,
  type ListRestrictedZonesQuery,
  type RestrictedZoneActionDto,
  type RestrictedZoneImportDto,
  type RestrictedZoneInputDto,
  type UpdateRestrictedZoneDto,
} from './admin-restricted-zones.dto';
import { AdminRestrictedZonesService } from './admin-restricted-zones.service';
import { assertAdminId } from './admin-management.dto';

@Controller('admin/restricted-zones')
@Roles(UserRole.ADMIN)
export class AdminRestrictedZonesController {
  public constructor(private readonly zones: AdminRestrictedZonesService) {}

  @Get()
  public list(
    @Query(new ZodValidationPipe(listRestrictedZonesQuerySchema)) query: ListRestrictedZonesQuery,
  ) {
    return this.zones.list(query);
  }

  @Post('import/preview')
  @SecurityRateLimit('RESTRICTED_ZONE_IMPORT')
  @UseGuards(SecurityRateLimitGuard)
  @AdminReadOnlyOperation()
  public previewImport(
    @Body(new ZodValidationPipe(restrictedZoneImportSchema)) body: RestrictedZoneImportDto,
  ) {
    return this.zones.previewImport(body);
  }

  @Post('import')
  @SecurityRateLimit('RESTRICTED_ZONE_IMPORT')
  @UseGuards(SecurityRateLimitGuard)
  @AdminSensitiveAction(AuditAction.RESTRICTED_ZONE_IMPORTED)
  public import(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(restrictedZoneImportSchema)) body: RestrictedZoneImportDto,
  ) {
    return this.zones.import(principal, body);
  }

  @Post()
  @AdminSensitiveAction(AuditAction.RESTRICTED_ZONE_DRAFT_CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(restrictedZoneInputSchema)) body: RestrictedZoneInputDto,
  ) {
    return this.zones.create(principal, body);
  }

  @Get(':id')
  public get(@Param('id') id: string) {
    return this.zones.get(assertAdminId(id));
  }

  @Patch(':id')
  @AdminSensitiveAction(AuditAction.RESTRICTED_ZONE_DRAFT_UPDATED)
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRestrictedZoneSchema)) body: UpdateRestrictedZoneDto,
  ) {
    return this.zones.update(principal, assertAdminId(id), body);
  }

  @Post(':id/actions/preview')
  @AdminReadOnlyOperation()
  public async preview(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(restrictedZoneInputSchema)) body: RestrictedZoneInputDto,
  ) {
    await this.zones.get(assertAdminId(id));
    return this.zones.preview(body);
  }

  @Post(':id/actions/publish')
  @AdminSensitiveAction(AuditAction.RESTRICTED_ZONE_PUBLISHED)
  public publish(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(restrictedZoneActionSchema)) body: RestrictedZoneActionDto,
  ) {
    return this.zones.publish(principal, assertAdminId(id), body);
  }

  @Post(':id/actions/archive')
  @AdminSensitiveAction(AuditAction.RESTRICTED_ZONE_ARCHIVED)
  public archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(restrictedZoneActionSchema)) body: RestrictedZoneActionDto,
  ) {
    return this.zones.archive(principal, assertAdminId(id), body);
  }

  @Post(':id/actions/create-version')
  @AdminSensitiveAction(AuditAction.RESTRICTED_ZONE_VERSION_CREATED)
  public createVersion(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createRestrictedZoneVersionSchema))
    body: CreateRestrictedZoneVersionDto,
  ) {
    return this.zones.createVersion(principal, assertAdminId(id), body);
  }
}
