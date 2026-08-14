import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { FlightPlanTemplateReviewModerationStatus } from './flight-plan-template.enums';

@Entity({ name: 'flight_plan_template_reviews' })
@Index('uq_template_reviews_rating', ['ratingId'], { unique: true })
export class FlightPlanTemplateReview {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'rating_id', type: 'bigint', unsigned: true })
  public ratingId!: string;

  @Column({ type: 'varchar', length: 1500 })
  public body!: string;

  @Column({
    name: 'moderation_status',
    type: 'enum',
    enum: FlightPlanTemplateReviewModerationStatus,
    default: FlightPlanTemplateReviewModerationStatus.VISIBLE,
  })
  public moderationStatus!: FlightPlanTemplateReviewModerationStatus;

  @Column({ name: 'moderated_at', type: 'datetime', precision: 3, nullable: true })
  public moderatedAt!: Date | null;

  @Column({ name: 'moderated_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  public moderatedByUserId!: string | null;

  @Column({ name: 'moderation_reason', type: 'varchar', length: 500, nullable: true })
  public moderationReason!: string | null;

  @Column({ name: 'moderation_revision', type: 'int', unsigned: true, default: 0 })
  public moderationRevision!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;
}
