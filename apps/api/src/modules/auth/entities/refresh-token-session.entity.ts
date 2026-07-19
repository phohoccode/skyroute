import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '@api/modules/users/entities/user.entity';

export type DeviceMetadata = Readonly<Record<string, unknown>>;

@Entity({ name: 'refresh_token_sessions' })
@Index('uq_refresh_token_sessions_token_hash', ['tokenHash'], { unique: true })
@Index('idx_refresh_token_sessions_user_id', ['userId'])
@Index('idx_refresh_token_sessions_expires_at', ['expiresAt'])
export class RefreshTokenSession {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  public userId!: string;

  @Column({ name: 'token_hash', type: 'varchar', length: 255, select: false })
  public tokenHash!: string;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3 })
  public expiresAt!: Date;

  @Column({ name: 'revoked_at', type: 'datetime', precision: 3, nullable: true })
  public revokedAt!: Date | null;

  @Column({ name: 'device_metadata', type: 'json', nullable: true })
  public deviceMetadata!: DeviceMetadata | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => User, (user) => user.refreshTokenSessions, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'user_id', referencedColumnName: 'id' })
  public user!: User;
}
