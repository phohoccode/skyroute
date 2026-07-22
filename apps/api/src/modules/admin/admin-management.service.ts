import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { AuditLogService } from '@api/modules/audit/audit-log.service';
import { AuditAction, AuditEntityType } from '@api/modules/audit/entities/audit-log.enums';
import { RefreshTokenSession } from '@api/modules/auth/entities/refresh-token-session.entity';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

import type {
  AdminStatusActionDto,
  CreateDroneModelDto,
  CreateDroneModelVersionDto,
  DroneModelActionDto,
  UpdateDroneModelDto,
} from './admin-management.dto';

function conflict(code: keyof typeof API_ERROR_CODES, message: string): ConflictException {
  return new ConflictException({ code: API_ERROR_CODES[code], message });
}
function userSnapshot(user: User): Record<string, unknown> {
  return {
    id: user.id,
    email: user.email.slice(0, 320),
    displayName: user.displayName.slice(0, 120),
    role: user.role,
    status: user.status,
    archivedAt: user.archivedAt?.toISOString() ?? null,
    updatedAt: user.updatedAt.toISOString(),
  };
}
function modelSnapshot(model: DroneModel): Record<string, unknown> {
  return {
    id: model.id,
    manufacturer: model.manufacturer,
    modelName: model.modelName,
    version: model.version,
    status: model.status,
    weightKg: model.weightKg,
    cruiseSpeedMps: model.cruiseSpeedMps,
    maxSpeedMps: model.maxSpeedMps,
    maxWindSpeedMps: model.maxWindSpeedMps,
    nominalFlightMinutes: model.nominalFlightMinutes,
    effectiveAt: model.effectiveAt?.toISOString() ?? null,
    publishedAt: model.publishedAt?.toISOString() ?? null,
    archivedAt: model.archivedAt?.toISOString() ?? null,
    updatedAt: model.updatedAt.toISOString(),
  };
}
function sameTime(actual: Date, expected: string): boolean {
  return actual.toISOString() === new Date(expected).toISOString();
}

@Injectable()
export class AdminManagementService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditLogService,
  ) {}

  public async listUsers(
    query: Readonly<{
      page: number;
      pageSize: number;
      role?: UserRole | 'USER' | 'ADMIN';
      search?: string;
      status?: UserStatus | 'ACTIVE' | 'LOCKED' | 'ARCHIVED';
    }>,
  ) {
    const builder = this.dataSource.getRepository(User).createQueryBuilder('user');
    if (query.search)
      builder.andWhere('(user.email LIKE :search OR user.display_name LIKE :search)', {
        search: `%${query.search}%`,
      });
    if (query.role) builder.andWhere('user.role = :role', { role: query.role });
    if (query.status) builder.andWhere('user.status = :status', { status: query.status });
    const [items, total] = await builder
      .orderBy('user.created_at', 'DESC')
      .addOrderBy('user.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { items: items.map(userSnapshot), page: query.page, pageSize: query.pageSize, total };
  }

  public async getUser(id: string): Promise<Record<string, unknown>> {
    const user = await this.dataSource.getRepository(User).findOneBy({ id });
    if (!user)
      throw new NotFoundException({
        code: API_ERROR_CODES.ADMIN_USER_NOT_FOUND,
        message: 'User was not found',
      });
    return userSnapshot(user);
  }

  public async changeUserStatus(
    principal: AuthenticatedPrincipal,
    id: string,
    target: UserStatus,
    input: AdminStatusActionDto,
  ): Promise<Record<string, unknown>> {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const user = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .where('user.id = :id', { id })
        .setLock('pessimistic_write')
        .getOne();
      if (!user)
        throw new NotFoundException({
          code: API_ERROR_CODES.ADMIN_USER_NOT_FOUND,
          message: 'User was not found',
        });
      if (user.id === principal.userId)
        throw conflict(
          'ADMIN_USER_SELF_STATUS_CHANGE_FORBIDDEN',
          'Administrators cannot change their own status',
        );
      if (!sameTime(user.updatedAt, input.expectedUpdatedAt))
        throw conflict('ADMIN_USER_VERSION_CONFLICT', 'User status was changed by another request');
      if (user.status === UserStatus.ARCHIVED)
        throw conflict('ADMIN_USER_ALREADY_ARCHIVED', 'Archived users cannot change status');
      if (user.status === target)
        throw conflict(
          target === UserStatus.LOCKED
            ? 'ADMIN_USER_ALREADY_LOCKED'
            : 'ADMIN_USER_STATUS_TRANSITION_INVALID',
          'User already has this status',
        );
      if (target === UserStatus.ACTIVE && user.status !== UserStatus.LOCKED)
        throw conflict(
          'ADMIN_USER_STATUS_TRANSITION_INVALID',
          'This status transition is not allowed',
        );
      if (target !== UserStatus.ACTIVE && user.role === UserRole.ADMIN) {
        const admins = await manager
          .getRepository(User)
          .createQueryBuilder('admin')
          .where('admin.role = :role AND admin.status = :status', {
            role: UserRole.ADMIN,
            status: UserStatus.ACTIVE,
          })
          .setLock('pessimistic_write')
          .getMany();
        if (admins.length <= 1)
          throw conflict(
            'ADMIN_LAST_ACTIVE_ADMIN_REQUIRED',
            'At least one active administrator is required',
          );
      }
      const before = userSnapshot(user);
      const now = new Date();
      user.status = target;
      user.archivedAt = target === UserStatus.ARCHIVED ? now : null;
      await manager.getRepository(User).save(user);
      const revoked =
        target === UserStatus.ACTIVE ? 0 : await this.revokeSessions(manager, user.id, now);
      const action =
        target === UserStatus.LOCKED
          ? AuditAction.USER_LOCKED
          : target === UserStatus.ACTIVE
            ? AuditAction.USER_UNLOCKED
            : AuditAction.USER_ARCHIVED;
      return {
        result: userSnapshot(user),
        audit: {
          action,
          entityType: AuditEntityType.USER,
          entityId: user.id,
          before,
          after: userSnapshot(user),
          changedFields: target === UserStatus.ARCHIVED ? ['archivedAt', 'status'] : ['status'],
          metadata: {
            reasonCode: input.reasonCode,
            ...(input.note ? { note: input.note } : {}),
            revokedSessionCount: revoked,
          },
        },
      };
    });
  }

  public async listDroneModels(
    query: Readonly<{
      page: number;
      pageSize: number;
      manufacturer?: string;
      search?: string;
      status?: DroneModelStatus | 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
    }>,
  ) {
    const builder = this.dataSource.getRepository(DroneModel).createQueryBuilder('model');
    if (query.search)
      builder.andWhere('(model.manufacturer LIKE :search OR model.model_name LIKE :search)', {
        search: `%${query.search}%`,
      });
    if (query.manufacturer)
      builder.andWhere('model.manufacturer = :manufacturer', {
        manufacturer: query.manufacturer,
      });
    if (query.status) builder.andWhere('model.status = :status', { status: query.status });
    const [items, total] = await builder
      .orderBy('model.updated_at', 'DESC')
      .addOrderBy('model.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { items: items.map(modelSnapshot), page: query.page, pageSize: query.pageSize, total };
  }
  public async getDroneModel(id: string): Promise<Record<string, unknown>> {
    const model = await this.dataSource.getRepository(DroneModel).findOneBy({ id });
    if (!model)
      throw new NotFoundException({
        code: API_ERROR_CODES.DRONE_MODEL_NOT_FOUND,
        message: 'Drone model was not found',
      });
    return modelSnapshot(model);
  }
  public async createDroneModel(
    principal: AuthenticatedPrincipal,
    input: CreateDroneModelDto,
  ): Promise<Record<string, unknown>> {
    try {
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const repository = manager.getRepository(DroneModel);
        const existing = await repository.findOneBy({
          manufacturer: input.manufacturer,
          modelName: input.modelName,
          version: input.version,
        });
        if (existing)
          throw conflict(
            'DRONE_MODEL_VERSION_ALREADY_EXISTS',
            'Drone model version already exists',
          );
        const model = await repository.save(
          repository.create({
            manufacturer: input.manufacturer,
            modelName: input.modelName,
            version: input.version,
            ...this.modelValues(input),
            status: DroneModelStatus.DRAFT,
            effectiveAt: null,
            publishedAt: null,
            archivedAt: null,
          }),
        );
        return {
          result: modelSnapshot(model),
          audit: {
            action: AuditAction.DRONE_MODEL_DRAFT_CREATED,
            entityType: AuditEntityType.DRONE_MODEL,
            entityId: model.id,
            before: {},
            after: modelSnapshot(model),
            changedFields: ['created'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicateVersion(error);
    }
  }
  public async updateDroneModel(
    principal: AuthenticatedPrincipal,
    id: string,
    input: UpdateDroneModelDto,
  ): Promise<Record<string, unknown>> {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const model = await this.lockModel(manager, id);
      if (model.status !== DroneModelStatus.DRAFT)
        throw conflict('DRONE_MODEL_DRAFT_REQUIRED', 'Only draft models can be edited');
      if (!sameTime(model.updatedAt, input.expectedUpdatedAt))
        throw conflict(
          'DRONE_MODEL_VERSION_CONFLICT',
          'Drone model was changed by another request',
        );
      const before = modelSnapshot(model);
      const values = this.modelValues(input);
      Object.assign(model, values);
      await manager.getRepository(DroneModel).save(model);
      const after = modelSnapshot(model);
      return {
        result: after,
        audit: {
          action: AuditAction.DRONE_MODEL_DRAFT_UPDATED,
          entityType: AuditEntityType.DRONE_MODEL,
          entityId: id,
          before,
          after,
          changedFields: Object.keys(values),
        },
      };
    });
  }
  public async publishDroneModel(
    principal: AuthenticatedPrincipal,
    id: string,
    input: DroneModelActionDto,
  ): Promise<Record<string, unknown>> {
    return this.transitionModel(
      principal,
      id,
      input,
      DroneModelStatus.ACTIVE,
      AuditAction.DRONE_MODEL_VERSION_PUBLISHED,
    );
  }
  public async archiveDroneModel(
    principal: AuthenticatedPrincipal,
    id: string,
    input: DroneModelActionDto,
  ): Promise<Record<string, unknown>> {
    return this.transitionModel(
      principal,
      id,
      input,
      DroneModelStatus.ARCHIVED,
      AuditAction.DRONE_MODEL_ARCHIVED,
    );
  }
  public async createDroneModelVersion(
    principal: AuthenticatedPrincipal,
    id: string,
    input: CreateDroneModelVersionDto,
  ): Promise<Record<string, unknown>> {
    try {
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const source = await this.lockModel(manager, id);
        if (!sameTime(source.updatedAt, input.expectedUpdatedAt))
          throw conflict(
            'DRONE_MODEL_VERSION_CONFLICT',
            'Drone model was changed by another request',
          );
        const repository = manager.getRepository(DroneModel);
        if (
          await repository.findOneBy({
            manufacturer: source.manufacturer,
            modelName: source.modelName,
            version: input.version,
          })
        )
          throw conflict(
            'DRONE_MODEL_VERSION_ALREADY_EXISTS',
            'Drone model version already exists',
          );
        const copy = await repository.save(
          repository.create({
            ...this.modelValues(source),
            manufacturer: source.manufacturer,
            modelName: source.modelName,
            version: input.version,
            status: DroneModelStatus.DRAFT,
            effectiveAt: null,
            publishedAt: null,
            archivedAt: null,
          }),
        );
        return {
          result: modelSnapshot(copy),
          audit: {
            action: AuditAction.DRONE_MODEL_VERSION_CREATED,
            entityType: AuditEntityType.DRONE_MODEL,
            entityId: copy.id,
            parent: { entityType: AuditEntityType.DRONE_MODEL, entityId: source.id },
            before: {},
            after: modelSnapshot(copy),
            changedFields: ['created', 'version'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicateVersion(error);
    }
  }
  private async transitionModel(
    principal: AuthenticatedPrincipal,
    id: string,
    input: DroneModelActionDto,
    target: DroneModelStatus,
    action: AuditAction,
  ): Promise<Record<string, unknown>> {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const model = await this.lockModel(manager, id);
      if (!sameTime(model.updatedAt, input.expectedUpdatedAt))
        throw conflict(
          'DRONE_MODEL_VERSION_CONFLICT',
          'Drone model was changed by another request',
        );
      if (model.status === DroneModelStatus.ARCHIVED)
        throw conflict('DRONE_MODEL_ALREADY_ARCHIVED', 'Drone model is already archived');
      if (target === DroneModelStatus.ACTIVE && model.status !== DroneModelStatus.DRAFT)
        throw conflict(
          'DRONE_MODEL_STATUS_TRANSITION_INVALID',
          'Only draft models can be published',
        );
      const before = modelSnapshot(model);
      const now = new Date();
      model.status = target;
      model.effectiveAt = target === DroneModelStatus.ACTIVE ? now : model.effectiveAt;
      model.publishedAt = target === DroneModelStatus.ACTIVE ? now : model.publishedAt;
      model.archivedAt = target === DroneModelStatus.ARCHIVED ? now : null;
      await manager.getRepository(DroneModel).save(model);
      const after = modelSnapshot(model);
      return {
        result: after,
        audit: {
          action,
          entityType: AuditEntityType.DRONE_MODEL,
          entityId: id,
          before,
          after,
          changedFields:
            target === DroneModelStatus.ACTIVE
              ? ['effectiveAt', 'publishedAt', 'status']
              : ['archivedAt', 'status'],
        },
      };
    });
  }
  private async lockModel(manager: EntityManager, id: string): Promise<DroneModel> {
    const model = await manager
      .getRepository(DroneModel)
      .createQueryBuilder('model')
      .where('model.id=:id', { id })
      .setLock('pessimistic_write')
      .getOne();
    if (!model)
      throw new NotFoundException({
        code: API_ERROR_CODES.DRONE_MODEL_NOT_FOUND,
        message: 'Drone model was not found',
      });
    return model;
  }
  private async revokeSessions(manager: EntityManager, userId: string, now: Date): Promise<number> {
    const result = await manager
      .getRepository(RefreshTokenSession)
      .createQueryBuilder()
      .update(RefreshTokenSession)
      .set({ revokedAt: now })
      .where('user_id=:userId', { userId })
      .andWhere('revoked_at IS NULL')
      .execute();
    return result.affected ?? 0;
  }
  private modelValues(input: Partial<CreateDroneModelDto> | DroneModel): Partial<DroneModel> {
    const values: Partial<DroneModel> = {};
    const decimalFields = [
      'weightKg',
      'cruiseSpeedMps',
      'maxSpeedMps',
      'maxWindSpeedMps',
      'nominalFlightMinutes',
    ] as const;

    for (const field of decimalFields) {
      if (input[field] !== undefined) values[field] = String(input[field]);
    }

    return values;
  }

  private rethrowDuplicateVersion(error: unknown): never {
    const driverError =
      error instanceof QueryFailedError && typeof error.driverError === 'object'
        ? (error.driverError as Readonly<{ code?: unknown }>)
        : undefined;
    if (driverError?.code === 'ER_DUP_ENTRY')
      throw conflict('DRONE_MODEL_VERSION_ALREADY_EXISTS', 'Drone model version already exists');
    throw error;
  }
}
