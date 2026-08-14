import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'flight_plan_template_ratings' })
@Index('uq_template_ratings_user_template', ['userId', 'templateId'], { unique: true })
@Index('idx_template_ratings_template_score', ['templateId', 'score'])
@Index('idx_template_ratings_version', ['templateVersionId'])
export class FlightPlanTemplateRating {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true })
  public templateId!: string;

  @Column({ name: 'template_version_id', type: 'bigint', unsigned: true })
  public templateVersionId!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  public userId!: string;

  @Column({ type: 'tinyint', unsigned: true })
  public score!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;
}
