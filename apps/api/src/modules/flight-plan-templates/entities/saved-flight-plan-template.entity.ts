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

import { FlightPlanTemplate } from './flight-plan-template.entity';

@Entity({ name: 'saved_flight_plan_templates' })
@Index('uq_saved_flight_plan_templates_user_template', ['userId', 'templateId'], { unique: true })
@Index('idx_saved_flight_plan_templates_user_created_id', ['userId', 'createdAt', 'id'])
@Index('idx_saved_flight_plan_templates_template_id', ['templateId'])
export class SavedFlightPlanTemplate {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  public userId!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true })
  public templateId!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'user_id', referencedColumnName: 'id' })
  public user!: User;

  @ManyToOne(() => FlightPlanTemplate, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'template_id', referencedColumnName: 'id' })
  public template!: FlightPlanTemplate;
}
