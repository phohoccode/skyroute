import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';

import type { CreateBatteryDto, UpdateBatteryDto } from './dto/battery.dto';
import type { BatteryId } from './dto/battery-id.dto';
import { toBatteryResponse, type BatteryResponse } from './dto/battery.response';
import { Battery } from './entities/battery.entity';
import { BatteryStatus, UserDroneStatus } from './entities/user-drone.enums';
import { UserDrone } from './entities/user-drone.entity';

function formatDecimal(value: number, scale: number): string {
  return value.toFixed(scale);
}

@Injectable()
export class BatteriesService {
  public constructor(private readonly dataSource: DataSource) {}

  public async create(
    principal: AuthenticatedPrincipal,
    userDroneId: string,
    input: CreateBatteryDto,
  ): Promise<BatteryResponse> {
    return this.dataSource.transaction(async (manager) => {
      const userDrone = await this.loadOwnedActiveUserDrone(
        manager,
        userDroneId,
        principal.userId,
        true,
      );
      const battery = manager.getRepository(Battery).create({
        userDroneId: userDrone.id,
        userDrone,
        name: input.name,
        capacity: formatDecimal(input.capacityMilliampHours, 3),
        healthPercent: formatDecimal(input.healthPercent ?? 100, 2),
        cycleCount: input.cycleCount ?? null,
        status: BatteryStatus.ACTIVE,
        archivedAt: null,
      });
      const saved = await manager.getRepository(Battery).save(battery);

      return toBatteryResponse(await this.loadOwnedBattery(manager, saved.id, principal.userId));
    });
  }

  public async list(principal: AuthenticatedPrincipal): Promise<readonly BatteryResponse[]> {
    const batteries = await this.dataSource
      .getRepository(Battery)
      .createQueryBuilder('battery')
      .innerJoinAndSelect('battery.userDrone', 'drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('drone.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('drone.status = :droneStatus', { droneStatus: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL')
      .andWhere('battery.status = :batteryStatus', { batteryStatus: BatteryStatus.ACTIVE })
      .andWhere('battery.archived_at IS NULL')
      .orderBy('battery.created_at', 'DESC')
      .addOrderBy('battery.id', 'DESC')
      .getMany();

    return batteries.map(toBatteryResponse);
  }

  public async getById(principal: AuthenticatedPrincipal, id: BatteryId): Promise<BatteryResponse> {
    return toBatteryResponse(
      await this.loadOwnedBattery(this.dataSource.manager, id, principal.userId),
    );
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: BatteryId,
    input: UpdateBatteryDto,
  ): Promise<BatteryResponse> {
    return this.dataSource.transaction(async (manager) => {
      const battery = await this.loadOwnedActiveBattery(manager, id, principal.userId, true);

      if (input.name !== undefined) {
        battery.name = input.name;
      }

      if (input.capacityMilliampHours !== undefined) {
        battery.capacity = formatDecimal(input.capacityMilliampHours, 3);
      }

      if (input.healthPercent !== undefined) {
        battery.healthPercent = formatDecimal(input.healthPercent, 2);
      }

      if (input.cycleCount !== undefined) {
        battery.cycleCount = input.cycleCount;
      }

      await manager.getRepository(Battery).save(battery);

      return toBatteryResponse(await this.loadOwnedBattery(manager, battery.id, principal.userId));
    });
  }

  public async archive(principal: AuthenticatedPrincipal, id: BatteryId): Promise<BatteryResponse> {
    return this.dataSource.transaction(async (manager) => {
      const battery = await this.loadOwnedActiveBattery(manager, id, principal.userId, true);

      battery.status = BatteryStatus.ARCHIVED;
      battery.archivedAt = new Date();
      await manager.getRepository(Battery).save(battery);

      return toBatteryResponse(battery);
    });
  }

  private async loadOwnedBattery(
    manager: EntityManager,
    id: string,
    ownerId: string,
  ): Promise<Battery> {
    const battery = await manager
      .getRepository(Battery)
      .createQueryBuilder('battery')
      .innerJoinAndSelect('battery.userDrone', 'drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('battery.id = :id', { id })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .getOne();

    if (battery === null) {
      throw new NotFoundException();
    }

    return battery;
  }

  private async loadOwnedActiveBattery(
    manager: EntityManager,
    id: string,
    ownerId: string,
    lock: boolean,
  ): Promise<Battery> {
    const query = manager
      .getRepository(Battery)
      .createQueryBuilder('battery')
      .innerJoinAndSelect('battery.userDrone', 'drone')
      .leftJoinAndSelect('drone.droneModel', 'droneModel')
      .where('battery.id = :id', { id })
      .andWhere('drone.owner_id = :ownerId', { ownerId })
      .andWhere('drone.status = :droneStatus', { droneStatus: UserDroneStatus.ACTIVE })
      .andWhere('drone.archived_at IS NULL')
      .andWhere('battery.status = :batteryStatus', { batteryStatus: BatteryStatus.ACTIVE })
      .andWhere('battery.archived_at IS NULL');

    if (lock) {
      query.setLock('pessimistic_write');
    }

    const battery = await query.getOne();

    if (battery === null) {
      throw new NotFoundException();
    }

    return battery;
  }

  private async loadOwnedActiveUserDrone(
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

    const userDrone = await query.getOne();

    if (userDrone === null) {
      throw new NotFoundException();
    }

    return userDrone;
  }
}
