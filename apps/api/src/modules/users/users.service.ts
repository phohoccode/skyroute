import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';

import { User } from './entities/user.entity';
import { UserRole, UserStatus } from './entities/user.enums';
import { EmailAlreadyExistsException } from './email-already-exists.exception';

export type CreateRegisteredUserInput = Readonly<{
  displayName: string;
  email: string;
  passwordHash: string;
}>;

type MysqlDuplicateError = Readonly<{
  code?: string;
}>;

function isMysqlDuplicateError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as MysqlDuplicateError).code === 'ER_DUP_ENTRY'
  );
}

@Injectable()
export class UsersService {
  public constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  public async ensureEmailAvailable(email: string): Promise<void> {
    const existingUser = await this.users.findOne({
      where: { email },
      withDeleted: true,
    });

    if (existingUser !== null) {
      throw new EmailAlreadyExistsException();
    }
  }

  public async createRegisteredUser(input: CreateRegisteredUserInput): Promise<User> {
    const user = this.users.create({
      email: input.email,
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });

    try {
      return await this.users.save(user);
    } catch (error) {
      if (isMysqlDuplicateError(error)) {
        throw new EmailAlreadyExistsException();
      }

      throw error;
    }
  }

  public findForAuthentication(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
  }

  public async recordSuccessfulLogin(userId: string, loggedInAt: Date): Promise<void> {
    await this.users.update({ id: userId }, { lastLoginAt: loggedInAt });
  }

  public async updateDisplayName(userId: string, displayName: string): Promise<User> {
    await this.users.update({ id: userId }, { displayName });
    const user = await this.users.findOneBy({ id: userId });

    if (user === null) {
      throw new Error('Authenticated user no longer exists');
    }

    return user;
  }

  public findCurrentUserById(userId: string): Promise<User | null> {
    return this.users.findOneBy({ id: userId });
  }
}
