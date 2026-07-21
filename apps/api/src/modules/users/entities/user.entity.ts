import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { RefreshTokenSession } from '@api/modules/auth/entities/refresh-token-session.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { AuditLog } from '@api/modules/audit/entities/audit-log.entity';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';

import { UserRole, UserStatus } from './user.enums';

@Entity({ name: 'users' })
@Index('uq_users_email', ['email'], { unique: true })
@Index('idx_users_status', ['status'])
export class User {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({
    type: 'varchar',
    length: 320,
    collation: 'utf8mb4_0900_ai_ci',
  })
  public email!: string;

  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    select: false,
  })
  public passwordHash!: string;

  @Column({ name: 'display_name', type: 'varchar', length: 120 })
  public displayName!: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  public role!: UserRole;

  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.ACTIVE })
  public status!: UserStatus;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @Column({
    name: 'last_login_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  public lastLoginAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'datetime', precision: 3 })
  public deletedAt!: Date | null;

  @OneToMany(() => RefreshTokenSession, (session) => session.user)
  public refreshTokenSessions!: RefreshTokenSession[];

  @OneToMany(() => UserDrone, (userDrone) => userDrone.owner)
  public userDrones!: UserDrone[];

  @OneToMany(() => FlightPlan, (flightPlan) => flightPlan.owner)
  public flightPlans!: FlightPlan[];

  @OneToMany(() => FlightLog, (flightLog) => flightLog.owner)
  public flightLogs!: FlightLog[];

  @OneToMany(() => AuditLog, (auditLog) => auditLog.actor)
  public auditLogs!: AuditLog[];
}
