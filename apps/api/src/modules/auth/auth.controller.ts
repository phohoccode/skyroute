import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { AllowRevokedSession } from '@api/common/auth/allow-revoked-session.decorator';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { Public } from '@api/common/auth/public.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';

import {
  AuthService,
  type RegisteredUserResponse,
  type CurrentUserResponse,
  type SuccessfulActionResponse,
} from './auth.service';
import { changePasswordSchema, type ChangePasswordDto } from './dto/change-password.dto';
import { loginSchema, type LoginDto } from './dto/login.dto';
import { refreshTokenSchema, type RefreshTokenDto } from './dto/refresh-token.dto';
import { registerSchema, type RegisterDto } from './dto/register.dto';
import { updateProfileSchema, type UpdateProfileDto } from './dto/update-profile.dto';
import type { AuthenticationResponse } from './auth.service';
import { AuthRateLimit } from './rate-limit/auth-rate-limit.decorator';
import { AuthRateLimitGuard } from './rate-limit/auth-rate-limit.guard';

@Controller('auth')
export class AuthController {
  public constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Public()
  @AuthRateLimit('REGISTER')
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.CREATED)
  public register(
    @Body(new ZodValidationPipe(registerSchema)) input: RegisterDto,
  ): Promise<RegisteredUserResponse> {
    return this.auth.register(input);
  }

  @Post('login')
  @Public()
  @AuthRateLimit('LOGIN')
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  public login(
    @Body(new ZodValidationPipe(loginSchema)) input: LoginDto,
  ): Promise<AuthenticationResponse> {
    return this.auth.login(input);
  }

  @Post('refresh')
  @Public()
  @AuthRateLimit('REFRESH')
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  public refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) input: RefreshTokenDto,
  ): Promise<AuthenticationResponse> {
    return this.auth.refresh(input.refreshToken);
  }

  @Post('logout')
  @AllowRevokedSession()
  @HttpCode(HttpStatus.OK)
  public logout(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<SuccessfulActionResponse> {
    return this.auth.logout(principal);
  }

  @Post('change-password')
  @AuthRateLimit('CHANGE_PASSWORD')
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  public changePassword(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(changePasswordSchema)) input: ChangePasswordDto,
  ): Promise<SuccessfulActionResponse> {
    return this.auth.changePassword(principal, input);
  }

  @Get('me')
  public getCurrentUser(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<CurrentUserResponse> {
    return this.auth.getCurrentUser(principal);
  }

  @Patch('me')
  public updateCurrentUser(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateProfileSchema)) input: UpdateProfileDto,
  ): Promise<CurrentUserResponse> {
    return this.auth.updateCurrentUser(principal, input);
  }
}
