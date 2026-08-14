import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { User } from '@api/modules/users/entities/user.entity';

import { FlightPlanTemplateCategory, FlightPlanTemplateStatus } from './flight-plan-template.enums';
import { FlightPlanTemplateVersion } from './flight-plan-template-version.entity';
import { FlightPlanTemplateMedia } from './flight-plan-template-media.entity';

@Entity({ name: 'flight_plan_templates' })
@Index('idx_flight_plan_templates_owner_deleted_updated_id', [
  'ownerId',
  'deletedAt',
  'updatedAt',
  'id',
])
@Index('idx_flight_plan_templates_source_flight_plan_id', ['sourceFlightPlanId'])
@Index('idx_flight_plan_templates_public_status_published_id', [
  'status',
  'deletedAt',
  'publishedAt',
  'id',
])
@Index('idx_flight_plan_templates_public_category_published_id', [
  'status',
  'category',
  'deletedAt',
  'publishedAt',
  'id',
])
export class FlightPlanTemplate {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'owner_id', type: 'bigint', unsigned: true })
  public ownerId!: string;

  @Column({ name: 'source_flight_plan_id', type: 'bigint', unsigned: true, nullable: true })
  public sourceFlightPlanId!: string | null;

  @Column({ type: 'varchar', length: 160 })
  public name!: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public description!: string | null;

  @Column({
    type: 'enum',
    enum: FlightPlanTemplateCategory,
    default: FlightPlanTemplateCategory.OTHER,
  })
  public category!: FlightPlanTemplateCategory;

  @Column({ name: 'location_label', type: 'varchar', length: 255, nullable: true })
  public locationLabel!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  public locality!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  public region!: string | null;

  @Column({ type: 'enum', enum: FlightPlanTemplateStatus, default: FlightPlanTemplateStatus.DRAFT })
  public status!: FlightPlanTemplateStatus;

  @Column({ name: 'current_version_id', type: 'bigint', unsigned: true, nullable: true })
  public currentVersionId!: string | null;

  @ManyToOne(() => FlightPlanTemplateVersion, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'current_version_id', referencedColumnName: 'id' })
  public currentVersion!: FlightPlanTemplateVersion | null;

  @Column({ name: 'pending_version_id', type: 'bigint', unsigned: true, nullable: true })
  public pendingVersionId!: string | null;

  @ManyToOne(() => FlightPlanTemplateVersion, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'pending_version_id', referencedColumnName: 'id' })
  public pendingVersion!: FlightPlanTemplateVersion | null;

  @Column({ name: 'cover_media_id', type: 'bigint', unsigned: true, nullable: true })
  public coverMediaId!: string | null;

  @Column({ name: 'published_at', type: 'datetime', precision: 3, nullable: true })
  public publishedAt!: Date | null;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @Column({ name: 'moderated_at', type: 'datetime', precision: 3, nullable: true })
  public moderatedAt!: Date | null;

  @Column({ name: 'moderated_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  public moderatedByUserId!: string | null;

  @Column({ name: 'moderation_reason', type: 'varchar', length: 500, nullable: true })
  public moderationReason!: string | null;

  @Column({ name: 'moderation_revision', type: 'int', unsigned: true, default: 0 })
  public moderationRevision!: number;

  @Column({ name: 'deleted_at', type: 'datetime', precision: 3, nullable: true })
  public deletedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'owner_id', referencedColumnName: 'id' })
  public owner!: User;

  @ManyToOne(() => FlightPlan, { nullable: true, onDelete: 'SET NULL', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'source_flight_plan_id', referencedColumnName: 'id' })
  public sourceFlightPlan!: FlightPlan | null;

  @OneToMany(() => FlightPlanTemplateVersion, (version) => version.template)
  public versions!: FlightPlanTemplateVersion[];

  @OneToMany(() => FlightPlanTemplateMedia, (media) => media.template)
  public media!: FlightPlanTemplateMedia[];
}
