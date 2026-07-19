import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { toDroneModelResponse, type DroneModelResponse } from './dto/drone-model.response';
import { DroneModel } from './entities/drone-model.entity';
import { DroneModelStatus } from './entities/drone-model.enums';

@Injectable()
export class DroneModelsService {
  public constructor(
    @InjectRepository(DroneModel)
    private readonly droneModels: Repository<DroneModel>,
  ) {}

  public async listActive(): Promise<readonly DroneModelResponse[]> {
    const models = await this.droneModels
      .createQueryBuilder('droneModel')
      .where('droneModel.status = :status', { status: DroneModelStatus.ACTIVE })
      .andWhere('droneModel.archived_at IS NULL')
      .orderBy('droneModel.manufacturer', 'ASC')
      .addOrderBy('droneModel.model_name', 'ASC')
      .addOrderBy('droneModel.version', 'ASC')
      .addOrderBy('droneModel.id', 'ASC')
      .getMany();

    return models.map(toDroneModelResponse);
  }
}
