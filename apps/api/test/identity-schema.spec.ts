import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage } from 'typeorm';

import { RefreshTokenSession } from '@api/modules/auth/entities/refresh-token-session.entity';
import { CreateIdentitySchema1784440450287 } from '@api/database/migrations/1784440450287-CreateIdentitySchema';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

describe('identity schema metadata', () => {
  const metadata = getMetadataArgsStorage();

  it('defines the MVP user roles and account statuses', () => {
    expect(Object.values(UserRole)).toEqual(['USER', 'ADMIN']);
    expect(Object.values(UserStatus)).toEqual(['ACTIVE', 'LOCKED', 'ARCHIVED']);
  });

  it('defines users with case-insensitive unique email and hidden password hash', () => {
    const userTable = metadata.tables.find((table) => table.target === User);
    const email = metadata.filterColumns(User).find((column) => column.propertyName === 'email');
    const passwordHash = metadata
      .filterColumns(User)
      .find((column) => column.propertyName === 'passwordHash');
    const emailIndex = metadata
      .filterIndices(User)
      .find((index) => index.name === 'uq_users_email');

    expect(userTable?.name).toBe('users');
    expect(email?.options).toMatchObject({
      type: 'varchar',
      length: 320,
      collation: 'utf8mb4_0900_ai_ci',
    });
    expect(passwordHash?.options.select).toBe(false);
    expect(emailIndex).toMatchObject({
      columns: ['email'],
      unique: true,
    });
  });

  it('defines refresh-token sessions with restricted user foreign keys', () => {
    const sessionTable = metadata.tables.find((table) => table.target === RefreshTokenSession);
    const relation = metadata
      .filterRelations(RefreshTokenSession)
      .find((item) => item.propertyName === 'user');
    const joinColumn = metadata
      .filterJoinColumns(RefreshTokenSession, 'user')
      .find((column) => column.name === 'user_id');
    const tokenHashIndex = metadata
      .filterIndices(RefreshTokenSession)
      .find((index) => index.name === 'uq_refresh_token_sessions_token_hash');

    expect(sessionTable?.name).toBe('refresh_token_sessions');
    expect(relation).toMatchObject({
      relationType: 'many-to-one',
      options: {
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
    });
    expect(joinColumn?.referencedColumnName).toBe('id');
    expect(tokenHashIndex).toMatchObject({
      columns: ['tokenHash'],
      unique: true,
    });
  });

  it('exposes the identity migration for TypeORM discovery', () => {
    expect(new CreateIdentitySchema1784440450287().name).toBe('CreateIdentitySchema1784440450287');
  });

  it('keeps the user-to-drone relationship available for future ownership checks', () => {
    const relation = metadata
      .filterRelations(User)
      .find((item) => item.propertyName === 'userDrones');

    expect(relation).toMatchObject({ relationType: 'one-to-many' });
  });
});
