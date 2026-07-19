import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Battery } from './entities/battery.entity';
import { UserDrone } from './entities/user-drone.entity';
import { BatteriesController } from './batteries.controller';
import { BatteriesService } from './batteries.service';
import { UserDronesController } from './user-drones.controller';
import { UserDronesService } from './user-drones.service';

@Module({
  imports: [TypeOrmModule.forFeature([UserDrone, Battery])],
  controllers: [UserDronesController, BatteriesController],
  providers: [UserDronesService, BatteriesService],
})
export class UserDronesModule {}
