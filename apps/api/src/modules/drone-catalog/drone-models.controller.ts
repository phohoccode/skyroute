import { Controller, Get } from '@nestjs/common';

import { DroneModelsService } from './drone-models.service';
import type { DroneModelResponse } from './dto/drone-model.response';

@Controller('drone-models')
export class DroneModelsController {
  public constructor(private readonly droneModels: DroneModelsService) {}

  @Get()
  public listActive(): Promise<readonly DroneModelResponse[]> {
    return this.droneModels.listActive();
  }
}
