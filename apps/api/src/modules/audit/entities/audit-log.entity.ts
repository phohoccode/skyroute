import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

import { AuditAction, AuditEntityType, AuditResult } from './audit-log.enums';

@Entity({ name: 'audit_logs' })
@Index('idx_audit_logs_created_at', ['createdAt'])
@Index('idx_audit_logs_actor_user_id', ['actorUserId'])
@Index('idx_audit_logs_entity', ['entityType', 'entityId'])
@Index('idx_audit_logs_action', ['action'])
@Index('idx_audit_logs_request_id', ['requestId'])
@Index('idx_audit_logs_result', ['result'])
export class AuditLog {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'actor_user_id', type: 'bigint', unsigned: true })
  public actorUserId!: string;

  @ManyToOne(() => User, (user) => user.auditLogs, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'actor_user_id' })
  public actor!: User;

  @Column({ name: 'actor_role', type: 'enum', enum: UserRole })
  public actorRole!: UserRole;

  @Column({ name: 'actor_status', type: 'enum', enum: UserStatus })
  public actorStatus!: UserStatus;

  @Column({ name: 'actor_identifier', type: 'varchar', length: 320 })
  public actorIdentifier!: string;

  @Column({ type: 'enum', enum: AuditAction })
  public action!: AuditAction;

  @Column({ name: 'entity_type', type: 'enum', enum: AuditEntityType })
  public entityType!: AuditEntityType;

  @Column({ name: 'entity_id', type: 'varchar', length: 80 })
  public entityId!: string;

  @Column({ name: 'parent_entity_type', type: 'enum', enum: AuditEntityType, nullable: true })
  public parentEntityType!: AuditEntityType | null;

  @Column({ name: 'parent_entity_id', type: 'varchar', length: 80, nullable: true })
  public parentEntityId!: string | null;

  @Column({ name: 'before_snapshot', type: 'json', nullable: true })
  public beforeSnapshot!: Record<string, unknown> | null;

  @Column({ name: 'after_snapshot', type: 'json', nullable: true })
  public afterSnapshot!: Record<string, unknown> | null;

  @Column({ name: 'changed_fields', type: 'json' })
  public changedFields!: readonly string[];

  @Column({ name: 'request_id', type: 'varchar', length: 128, nullable: true })
  public requestId!: string | null;

  @Column({ name: 'request_method', type: 'varchar', length: 8, nullable: true })
  public requestMethod!: string | null;

  @Column({ name: 'request_path', type: 'varchar', length: 512, nullable: true })
  public requestPath!: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 256, nullable: true })
  public userAgent!: string | null;

  @Column({ name: 'client_ip', type: 'varchar', length: 64, nullable: true })
  public clientIp!: string | null;

  @Column({ type: 'enum', enum: AuditResult })
  public result!: AuditResult;

  @Column({ name: 'failure_code', type: 'varchar', length: 80, nullable: true })
  public failureCode!: string | null;

  @Column({ name: 'metadata_version', type: 'varchar', length: 40 })
  public metadataVersion!: string;

  @Column({ type: 'json', nullable: true })
  public metadata!: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;
}
