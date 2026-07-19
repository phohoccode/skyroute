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

import { createUserDroneSchema, type CreateUserDroneDto } from './dto/create-user-drone.dto';
import { userDroneIdSchema, type UserDroneId } from './dto/user-drone-id.dto';
import type { UserDroneResponse } from './dto/user-drone.response';
import { updateUserDroneSchema, type UpdateUserDroneDto } from './dto/update-user-drone.dto';
import { UserDronesService } from './user-drones.service';

@Controller('drones')
export class UserDronesController {
  public constructor(private readonly userDrones: UserDronesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createUserDroneSchema)) input: CreateUserDroneDto,
  ): Promise<UserDroneResponse> {
    return this.userDrones.create(principal, input);
  }

  @Get()
  public list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<readonly UserDroneResponse[]> {
    return this.userDrones.list(principal);
  }

  @Get(':id')
  public getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(userDroneIdSchema)) id: UserDroneId,
  ): Promise<UserDroneResponse> {
    return this.userDrones.getById(principal, id);
  }

  @Patch(':id')
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(userDroneIdSchema)) id: UserDroneId,
    @Body(new ZodValidationPipe(updateUserDroneSchema)) input: UpdateUserDroneDto,
  ): Promise<UserDroneResponse> {
    return this.userDrones.update(principal, id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  public archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(userDroneIdSchema)) id: UserDroneId,
  ): Promise<UserDroneResponse> {
    return this.userDrones.archive(principal, id);
  }
}
