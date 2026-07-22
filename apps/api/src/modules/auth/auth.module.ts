import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SecurityRateLimitModule } from '@api/common/rate-limit/security-rate-limit.module';

import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordHasherService } from './services/password-hasher.service';
import { RefreshSessionService } from './services/refresh-session.service';
import { TokenService } from './services/token.service';
import { RefreshTokenSession } from './entities/refresh-token-session.entity';
import { AuthRateLimitGuard } from './rate-limit/auth-rate-limit.guard';

@Module({
  imports: [SecurityRateLimitModule, UsersModule, TypeOrmModule.forFeature([RefreshTokenSession])],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordHasherService,
    TokenService,
    RefreshSessionService,
    AuthRateLimitGuard,
  ],
  exports: [TokenService, RefreshSessionService],
})
export class AuthModule {}
