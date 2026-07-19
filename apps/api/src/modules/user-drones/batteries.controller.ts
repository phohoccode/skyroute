import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';

import { BatteriesService } from './batteries.service';
import {
  createBatterySchema,
  type CreateBatteryDto,
  type UpdateBatteryDto,
  updateBatterySchema,
} from './dto/battery.dto';
import { batteryIdSchema, type BatteryId } from './dto/battery-id.dto';
import type { BatteryResponse } from './dto/battery.response';
import { userDroneIdSchema, type UserDroneId } from './dto/user-drone-id.dto';

@Controller()
export class BatteriesController {
  public constructor(private readonly batteries: BatteriesService) {}

  @Post('drones/:userDroneId/batteries')
  @HttpCode(HttpStatus.CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userDroneId', new ZodValidationPipe(userDroneIdSchema)) userDroneId: UserDroneId,
    @Body(new ZodValidationPipe(createBatterySchema)) input: CreateBatteryDto,
  ): Promise<BatteryResponse> {
    return this.batteries.create(principal, userDroneId, input);
  }

  @Get('batteries')
  public list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<readonly BatteryResponse[]> {
    return this.batteries.list(principal);
  }

  @Get('batteries/:id')
  public getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(batteryIdSchema)) id: BatteryId,
  ): Promise<BatteryResponse> {
    return this.batteries.getById(principal, id);
  }

  @Patch('batteries/:id')
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(batteryIdSchema)) id: BatteryId,
    @Body(new ZodValidationPipe(updateBatterySchema)) input: UpdateBatteryDto,
  ): Promise<BatteryResponse> {
    return this.batteries.update(principal, id, input);
  }

  @Delete('batteries/:id')
  @HttpCode(HttpStatus.OK)
  public archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(batteryIdSchema)) id: BatteryId,
  ): Promise<BatteryResponse> {
    return this.batteries.archive(principal, id);
  }
}
