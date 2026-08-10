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

import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { User } from '@api/modules/users/entities/user.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { FlightPlanStatus } from './flight-plan.enums';
import { Waypoint } from './waypoint.entity';

@Entity({ name: 'flight_plans' })
@Index('idx_flight_plans_owner_archived_scheduled_id', [
  'ownerId',
  'archivedAt',
  'scheduledAt',
  'id',
])
@Index('idx_flight_plans_owner_status_archived_scheduled_id', [
  'ownerId',
  'status',
  'archivedAt',
  'scheduledAt',
  'id',
])
@Index('idx_flight_plans_user_drone_id', ['userDroneId'])
@Index('idx_flight_plans_battery_id', ['batteryId'])
@Index('idx_flight_plans_source_template_id', ['sourceTemplateId'])
@Index('idx_flight_plans_source_template_version_id', ['sourceTemplateVersionId'])
@Index('idx_flight_plans_owner_source_template_created_id', [
  'ownerId',
  'sourceTemplateId',
  'createdAt',
  'id',
])
@Index('idx_flight_plans_scheduled_at', ['scheduledAt'])
@Index('idx_flight_plans_archived_at', ['archivedAt'])
export class FlightPlan {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'owner_id', type: 'bigint', unsigned: true })
  public ownerId!: string;

  @Column({ name: 'user_drone_id', type: 'bigint', unsigned: true })
  public userDroneId!: string;

  @Column({ name: 'battery_id', type: 'bigint', unsigned: true })
  public batteryId!: string;

  @Column({ name: 'source_template_id', type: 'bigint', unsigned: true, nullable: true })
  public sourceTemplateId!: string | null;

  @Column({ name: 'source_template_version_id', type: 'bigint', unsigned: true, nullable: true })
  public sourceTemplateVersionId!: string | null;

  @Column({ type: 'varchar', length: 160 })
  public name!: string;

  @Column({ type: 'enum', enum: FlightPlanStatus, default: FlightPlanStatus.DRAFT })
  public status!: FlightPlanStatus;

  @Column({ name: 'scheduled_at', type: 'datetime', precision: 3 })
  public scheduledAt!: Date;

  @Column({ name: 'reserve_percent', type: 'decimal', precision: 5, scale: 2, default: '20.00' })
  public reservePercent!: string;

  @Column({ name: 'route_version', type: 'int', unsigned: true, default: 0 })
  public routeVersion!: number;

  @Column({ name: 'ready_analysis_id', type: 'bigint', unsigned: true, nullable: true })
  public readyAnalysisId!: string | null;

  @Column({ name: 'ready_safety_evaluation_id', type: 'bigint', unsigned: true, nullable: true })
  public readySafetyEvaluationId!: string | null;

  @Column({ name: 'ready_at', type: 'datetime', precision: 3, nullable: true })
  public readyAt!: Date | null;

  @Column({ name: 'ready_route_version', type: 'int', unsigned: true, nullable: true })
  public readyRouteVersion!: number | null;

  @Column({ name: 'ready_input_hash', type: 'char', length: 64, nullable: true })
  public readyInputHash!: string | null;

  @Column({ name: 'ready_rule_set_version', type: 'varchar', length: 80, nullable: true })
  public readyRuleSetVersion!: string | null;

  @Column({ name: 'ready_safety_status', type: 'varchar', length: 32, nullable: true })
  public readySafetyStatus!: string | null;

  @Column({
    name: 'route_geometry',
    type: 'linestring',
    spatialFeatureType: 'LineString',
    srid: 4326,
    nullable: true,
  })
  public routeGeometry!: string | null;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => User, (user) => user.flightPlans, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'owner_id', referencedColumnName: 'id' })
  public owner!: User;

  @ManyToOne(() => UserDrone, (userDrone) => userDrone.flightPlans, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'user_drone_id', referencedColumnName: 'id' })
  public userDrone!: UserDrone;

  @ManyToOne(() => Battery, (battery) => battery.flightPlans, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'battery_id', referencedColumnName: 'id' })
  public battery!: Battery;

  @OneToMany(() => Waypoint, (waypoint) => waypoint.flightPlan)
  public waypoints!: Waypoint[];

  @OneToMany(() => FlightAnalysis, (analysis) => analysis.flightPlan)
  public analyses!: FlightAnalysis[];

  @OneToMany(() => FlightLog, (flightLog) => flightLog.flightPlan)
  public flightLogs!: FlightLog[];
}
