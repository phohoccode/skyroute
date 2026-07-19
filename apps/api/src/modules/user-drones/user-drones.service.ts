import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';

import type { CreateUserDroneDto } from './dto/create-user-drone.dto';
import type { UserDroneId } from './dto/user-drone-id.dto';
import { toUserDroneResponse, type UserDroneResponse } from './dto/user-drone.response';
import type { UpdateUserDroneDto } from './dto/update-user-drone.dto';
import { UserDrone } from './entities/user-drone.entity';
import { UserDroneStatus } from './entities/user-drone.enums';

@Injectable()
export class UserDronesService {
  public constructor(private readonly dataSource: DataSource) {}

  public async create(
    principal: AuthenticatedPrincipal,
    input: CreateUserDroneDto,
  ): Promise<UserDroneResponse> {
    return this.dataSource.transaction(async (manager) => {
      const configuration = await this.resolveConfiguration(manager, input);
      const drone = manager.getRepository(UserDrone).create({
        ownerId: principal.userId,
        displayName: input.displayName,
        status: UserDroneStatus.ACTIVE,
        archivedAt: null,
        ...configuration,
      });
      const saved = await manager.getRepository(UserDrone).save(drone);

      return toUserDroneResponse(await this.loadOwnedDrone(manager, saved.id, principal.userId));
    });
  }

  public async list(principal: AuthenticatedPrincipal): Promise<readonly UserDroneResponse[]> {
    const drones = await this.dataSource
      .getRepository(UserDrone)
      .createQueryBuilder('drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL')
      .orderBy('drone.created_at', 'DESC')
      .addOrderBy('drone.id', 'DESC')
      .getMany();

    return drones.map(toUserDroneResponse);
  }

  public async getById(
    principal: AuthenticatedPrincipal,
    id: UserDroneId,
  ): Promise<UserDroneResponse> {
    return toUserDroneResponse(
      await this.loadOwnedDrone(this.dataSource.manager, id, principal.userId),
    );
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: UserDroneId,
    input: UpdateUserDroneDto,
  ): Promise<UserDroneResponse> {
    return this.dataSource.transaction(async (manager) => {
      const drone = await this.loadOwnedActiveDrone(manager, id, principal.userId, true);

      if (input.displayName !== undefined) {
        drone.displayName = input.displayName;
      }

      if (input.droneModelId !== undefined || input.customSpecs !== undefined) {
        Object.assign(drone, await this.resolveConfiguration(manager, input));
      }

      await manager.getRepository(UserDrone).save(drone);

      return toUserDroneResponse(await this.loadOwnedDrone(manager, drone.id, principal.userId));
    });
  }

  public async archive(
    principal: AuthenticatedPrincipal,
    id: UserDroneId,
  ): Promise<UserDroneResponse> {
    return this.dataSource.transaction(async (manager) => {
      const drone = await this.loadOwnedActiveDrone(manager, id, principal.userId, true);

      drone.status = UserDroneStatus.ARCHIVED;
      drone.archivedAt = new Date();
      await manager.getRepository(UserDrone).save(drone);

      return toUserDroneResponse(drone);
    });
  }

  private async loadOwnedDrone(
    manager: EntityManager,
    id: string,
    ownerId: string,
  ): Promise<UserDrone> {
    const drone = await manager
      .getRepository(UserDrone)
      .createQueryBuilder('drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.id = :id', { id })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .getOne();

    if (drone === null) {
      throw new NotFoundException();
    }

    return drone;
  }

  private async loadOwnedActiveDrone(
    manager: EntityManager,
    id: string,
    ownerId: string,
    lock: boolean,
  ): Promise<UserDrone> {
    const query = manager
      .getRepository(UserDrone)
      .createQueryBuilder('drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.id = :id', { id })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .andWhere('drone.status = :status', { status: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL');

    if (lock) {
      query.setLock('pessimistic_write');
    }

    const drone = await query.getOne();

    if (drone === null) {
      throw new NotFoundException();
    }

    return drone;
  }

  private async resolveConfiguration(
    manager: EntityManager,
    input: Pick<CreateUserDroneDto | UpdateUserDroneDto, 'customSpecs' | 'droneModelId'>,
  ): Promise<
    Pick<UserDrone, 'customSpecs' | 'droneModel' | 'droneModelId' | 'isCustomConfiguration'>
  > {
    if (input.droneModelId !== undefined) {
      const droneModel = await this.loadActiveDroneModel(manager, input.droneModelId);

      return {
        isCustomConfiguration: false,
        droneModelId: droneModel.id,
        droneModel,
        customSpecs: null,
      };
    }

    if (input.customSpecs !== undefined) {
      return {
        isCustomConfiguration: true,
        droneModelId: null,
        droneModel: null,
        customSpecs: input.customSpecs,
      };
    }

    throw new Error('A drone configuration is required');
  }

  private async loadActiveDroneModel(manager: EntityManager, id: string): Promise<DroneModel> {
    const model = await manager
      .getRepository(DroneModel)
      .createQueryBuilder('droneModel')
      .where('droneModel.id = :id', { id })
      .andWhere('droneModel.status = :status', { status: DroneModelStatus.ACTIVE })
      .andWhere('droneModel.archived_at IS NULL')
      .getOne();

    if (model === null) {
      throw new NotFoundException();
    }

    return model;
  }
}
