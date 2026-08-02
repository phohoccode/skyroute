import { Body, Controller, Get, Param, Post, Patch, Query } from '@nestjs/common';

import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { AdminSensitiveAction } from '@api/modules/audit/admin-sensitive-action.decorator';
import { AuditAction } from '@api/modules/audit/entities/audit-log.enums';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

import { AdminManagementService } from './admin-management.service';
import {
  adminListDroneModelsQuerySchema,
  adminListUsersQuerySchema,
  adminStatusActionSchema,
  assertAdminId,
  bulkCreateDroneModelDraftsSchema,
  createDroneModelSchema,
  createDroneModelVersionSchema,
  droneModelActionSchema,
  updateDroneModelSchema,
  type AdminListDroneModelsQuery,
  type AdminListUsersQuery,
  type AdminStatusActionDto,
  type BulkCreateDroneModelDraftsDto,
  type CreateDroneModelDto,
  type CreateDroneModelVersionDto,
  type DroneModelActionDto,
  type UpdateDroneModelDto,
} from './admin-management.dto';

@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminManagementController {
  public constructor(private readonly management: AdminManagementService) {}
  @Get('users') public listUsers(
    @Query(new ZodValidationPipe(adminListUsersQuerySchema)) query: AdminListUsersQuery,
  ) {
    return this.management.listUsers(query);
  }
  @Get('users/:id') public getUser(@Param('id') id: string) {
    return this.management.getUser(assertAdminId(id));
  }
  @Post('users/:id/actions/lock') @AdminSensitiveAction(AuditAction.USER_LOCKED) public lock(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminStatusActionSchema)) body: AdminStatusActionDto,
  ) {
    return this.management.changeUserStatus(p, assertAdminId(id), UserStatus.LOCKED, body);
  }
  @Post('users/:id/actions/unlock') @AdminSensitiveAction(AuditAction.USER_UNLOCKED) public unlock(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminStatusActionSchema)) body: AdminStatusActionDto,
  ) {
    return this.management.changeUserStatus(p, assertAdminId(id), UserStatus.ACTIVE, body);
  }
  @Post('users/:id/actions/archive')
  @AdminSensitiveAction(AuditAction.USER_ARCHIVED)
  public archiveUser(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminStatusActionSchema)) body: AdminStatusActionDto,
  ) {
    return this.management.changeUserStatus(p, assertAdminId(id), UserStatus.ARCHIVED, body);
  }
  @Get('drone-models') public listModels(
    @Query(new ZodValidationPipe(adminListDroneModelsQuerySchema)) query: AdminListDroneModelsQuery,
  ) {
    return this.management.listDroneModels(query);
  }
  @Get('drone-models/:id') public getModel(@Param('id') id: string) {
    return this.management.getDroneModel(assertAdminId(id));
  }
  @Post('drone-models')
  @AdminSensitiveAction(AuditAction.DRONE_MODEL_DRAFT_CREATED)
  public createModel(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createDroneModelSchema)) body: CreateDroneModelDto,
  ) {
    return this.management.createDroneModel(p, body);
  }
  @Post('drone-models/bulk-drafts')
  @AdminSensitiveAction(AuditAction.DRONE_MODEL_DRAFT_CREATED)
  public createModelsBulk(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(bulkCreateDroneModelDraftsSchema))
    body: BulkCreateDroneModelDraftsDto,
  ) {
    return this.management.createDroneModelsBulk(p, body);
  }
  @Patch('drone-models/:id')
  @AdminSensitiveAction(AuditAction.DRONE_MODEL_DRAFT_UPDATED)
  public updateModel(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateDroneModelSchema)) body: UpdateDroneModelDto,
  ) {
    return this.management.updateDroneModel(p, assertAdminId(id), body);
  }
  @Post('drone-models/:id/actions/publish')
  @AdminSensitiveAction(AuditAction.DRONE_MODEL_VERSION_PUBLISHED)
  public publish(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(droneModelActionSchema)) body: DroneModelActionDto,
  ) {
    return this.management.publishDroneModel(p, assertAdminId(id), body);
  }
  @Post('drone-models/:id/actions/archive')
  @AdminSensitiveAction(AuditAction.DRONE_MODEL_ARCHIVED)
  public archiveModel(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(droneModelActionSchema)) body: DroneModelActionDto,
  ) {
    return this.management.archiveDroneModel(p, assertAdminId(id), body);
  }
  @Post('drone-models/:id/actions/create-version')
  @AdminSensitiveAction(AuditAction.DRONE_MODEL_VERSION_CREATED)
  public createVersion(
    @CurrentPrincipal() p: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createDroneModelVersionSchema)) body: CreateDroneModelVersionDto,
  ) {
    return this.management.createDroneModelVersion(p, assertAdminId(id), body);
  }
}
