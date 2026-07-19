import { Injectable } from '@nestjs/common';

import {
  assertUserCanAuthenticate,
  InvalidAccessTokenException,
  InvalidCredentialsException,
} from './auth.exceptions';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { UpdateProfileDto } from './dto/update-profile.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { PasswordHasherService } from './services/password-hasher.service';
import { RefreshSessionService } from './services/refresh-session.service';
import { TokenService } from './services/token.service';
import { UsersService } from '../users/users.service';
import type { User } from '../users/entities/user.entity';

export type RegisteredUserResponse = Readonly<{
  createdAt: Date;
  displayName: string;
  email: string;
  id: string;
  role: User['role'];
  status: User['status'];
}>;

export type AuthenticatedUserResponse = Readonly<{
  displayName: string;
  email: string;
  id: string;
  role: User['role'];
  status: User['status'];
}>;

export type AuthenticationResponse = Readonly<{
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  tokenType: 'Bearer';
  user: AuthenticatedUserResponse;
}>;

export type SuccessfulActionResponse = Readonly<{
  success: true;
}>;

export type CurrentUserResponse = Readonly<{
  createdAt: Date;
  displayName: string;
  email: string;
  id: string;
  lastLoginAt: Date | null;
  role: User['role'];
  status: User['status'];
  updatedAt: Date;
}>;

@Injectable()
export class AuthService {
  public constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly refreshSessions: RefreshSessionService,
    private readonly tokens: TokenService,
  ) {}

  public async register(input: RegisterDto): Promise<RegisteredUserResponse> {
    await this.users.ensureEmailAvailable(input.email);
    const passwordHash = await this.passwordHasher.hash(input.password);
    const user = await this.users.createRegisteredUser({
      email: input.email,
      displayName: input.displayName,
      passwordHash,
    });

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
    };
  }

  public async login(input: LoginDto): Promise<AuthenticationResponse> {
    const user = await this.users.findForAuthentication(input.email);

    if (user === null || !(await this.passwordHasher.verify(input.password, user.passwordHash))) {
      throw new InvalidCredentialsException();
    }

    assertUserCanAuthenticate(user.status);
    const session = await this.refreshSessions.create(user.id);
    await this.users.recordSuccessfulLogin(user.id, new Date());

    return this.createAuthenticationResponse(user, session.session.id, session.refreshToken);
  }

  public async refresh(refreshToken: string): Promise<AuthenticationResponse> {
    const session = await this.refreshSessions.rotate(refreshToken);

    return this.createAuthenticationResponse(
      session.user,
      session.session.id,
      session.refreshToken,
    );
  }

  public async logout(principal: AuthenticatedPrincipal): Promise<SuccessfulActionResponse> {
    await this.refreshSessions.revokeCurrentSession(principal);

    return { success: true };
  }

  public async changePassword(
    principal: AuthenticatedPrincipal,
    input: ChangePasswordDto,
  ): Promise<SuccessfulActionResponse> {
    const newPasswordHash = await this.passwordHasher.hash(input.newPassword);
    await this.refreshSessions.changePasswordAndRevokeSessions({
      userId: principal.userId,
      sessionId: principal.sessionId,
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
      newPasswordHash,
    });

    return { success: true };
  }

  public async getCurrentUser(principal: AuthenticatedPrincipal): Promise<CurrentUserResponse> {
    const user = await this.users.findCurrentUserById(principal.userId);

    if (user === null) {
      throw new InvalidAccessTokenException();
    }

    return this.toCurrentUserResponse(user);
  }

  public async updateCurrentUser(
    principal: AuthenticatedPrincipal,
    input: UpdateProfileDto,
  ): Promise<CurrentUserResponse> {
    const user = await this.users.updateDisplayName(principal.userId, input.displayName);

    return this.toCurrentUserResponse(user);
  }

  private createAuthenticationResponse(
    user: User,
    sessionId: string,
    refreshToken: string,
  ): AuthenticationResponse {
    const access = this.tokens.issueAccessToken(user, sessionId);

    return {
      accessToken: access.accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: access.expiresIn,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        status: user.status,
      },
    };
  }

  private toCurrentUserResponse(user: User): CurrentUserResponse {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
