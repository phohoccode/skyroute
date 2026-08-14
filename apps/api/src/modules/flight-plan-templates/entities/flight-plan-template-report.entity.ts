import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import {
  FlightPlanTemplateModerationAction,
  FlightPlanTemplateReportReason,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReportTargetType,
} from './flight-plan-template.enums';

@Entity({ name: 'flight_plan_template_reports' })
@Index(
  'uq_template_reports_open_reporter_target',
  ['openReporterUserId', 'targetType', 'targetId'],
  {
    unique: true,
  },
)
@Index('idx_template_reports_queue', ['status', 'createdAt', 'id'])
@Index('idx_template_reports_target', ['targetType', 'targetId', 'status'])
export class FlightPlanTemplateReport {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'reporter_user_id', type: 'bigint', unsigned: true })
  public reporterUserId!: string;

  @Column({
    name: 'open_reporter_user_id',
    type: 'bigint',
    unsigned: true,
    nullable: true,
    select: false,
    insert: false,
    update: false,
  })
  public openReporterUserId!: string | null;

  @Column({ name: 'target_type', type: 'enum', enum: FlightPlanTemplateReportTargetType })
  public targetType!: FlightPlanTemplateReportTargetType;

  @Column({ name: 'target_id', type: 'bigint', unsigned: true })
  public targetId!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true, nullable: true })
  public templateId!: string | null;

  @Column({ name: 'review_id', type: 'bigint', unsigned: true, nullable: true })
  public reviewId!: string | null;

  @Column({ name: 'reported_version_id', type: 'bigint', unsigned: true, nullable: true })
  public reportedVersionId!: string | null;

  @Column({ name: 'target_updated_at', type: 'datetime', precision: 3 })
  public targetUpdatedAt!: Date;

  @Column({ type: 'enum', enum: FlightPlanTemplateReportReason })
  public reason!: FlightPlanTemplateReportReason;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public details!: string | null;

  @Column({ type: 'enum', enum: FlightPlanTemplateReportStatus })
  public status!: FlightPlanTemplateReportStatus;

  @Column({ name: 'resolved_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  public resolvedByUserId!: string | null;

  @Column({
    name: 'resolution_action',
    type: 'enum',
    enum: FlightPlanTemplateModerationAction,
    nullable: true,
  })
  public resolutionAction!: FlightPlanTemplateModerationAction | null;

  @Column({ name: 'resolution_reason', type: 'varchar', length: 500, nullable: true })
  public resolutionReason!: string | null;

  @Column({ name: 'moderator_note', type: 'varchar', length: 1000, nullable: true })
  public moderatorNote!: string | null;

  @Column({ name: 'resolved_at', type: 'datetime', precision: 3, nullable: true })
  public resolvedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;
}
