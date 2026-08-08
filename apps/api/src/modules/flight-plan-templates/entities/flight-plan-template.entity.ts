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

import { FlightPlanTemplateWaypoint } from './flight-plan-template-waypoint.entity';

@Entity({ name: 'flight_plan_templates' })
@Index('idx_flight_plan_templates_owner_deleted_updated_id', [
  'ownerId',
  'deletedAt',
  'updatedAt',
  'id',
])
@Index('idx_flight_plan_templates_source_flight_plan_id', ['sourceFlightPlanId'])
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

  @Column({ name: 'reserve_percent', type: 'decimal', precision: 5, scale: 2 })
  public reservePercent!: string;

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

  @OneToMany(() => FlightPlanTemplateWaypoint, (waypoint) => waypoint.template)
  public waypoints!: FlightPlanTemplateWaypoint[];
}
