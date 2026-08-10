import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import { FlightPlanTemplate } from './flight-plan-template.entity';
import { FlightPlanTemplateVersionWaypoint } from './flight-plan-template-version-waypoint.entity';

@Entity({ name: 'flight_plan_template_versions' })
@Index('uq_flight_plan_template_versions_template_number', ['templateId', 'versionNumber'], {
  unique: true,
})
@Index('uq_flight_plan_template_versions_id_template', ['id', 'templateId'], { unique: true })
@Index('idx_flight_plan_template_versions_distance', ['routeDistanceMeters'])
@Index('idx_flight_plan_template_versions_duration', ['routeDurationSeconds'])
export class FlightPlanTemplateVersion {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true })
  public templateId!: string;

  @Column({ name: 'version_number', type: 'int', unsigned: true })
  public versionNumber!: number;

  @Column({ name: 'source_flight_plan_id', type: 'bigint', unsigned: true, nullable: true })
  public sourceFlightPlanId!: string | null;

  @Column({ name: 'reserve_percent', type: 'decimal', precision: 5, scale: 2 })
  public reservePercent!: string;

  @Column({ name: 'route_distance_meters', type: 'decimal', precision: 14, scale: 3 })
  public routeDistanceMeters!: string;

  @Column({ name: 'route_duration_seconds', type: 'decimal', precision: 14, scale: 3 })
  public routeDurationSeconds!: string;

  @Column({ name: 'waypoint_count', type: 'int', unsigned: true })
  public waypointCount!: number;

  @Column({ name: 'centroid_latitude', type: 'decimal', precision: 10, scale: 7 })
  public centroidLatitude!: string;

  @Column({ name: 'centroid_longitude', type: 'decimal', precision: 11, scale: 7 })
  public centroidLongitude!: string;

  @Column({ name: 'route_bounds', type: 'json' })
  public routeBounds!: Readonly<{ east: number; north: number; south: number; west: number }>;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightPlanTemplate, (template) => template.versions, {
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'template_id', referencedColumnName: 'id' })
  public template!: FlightPlanTemplate;

  @ManyToOne(() => FlightPlan, { nullable: true, onDelete: 'SET NULL', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'source_flight_plan_id', referencedColumnName: 'id' })
  public sourceFlightPlan!: FlightPlan | null;

  @OneToMany(() => FlightPlanTemplateVersionWaypoint, (waypoint) => waypoint.version)
  public waypoints!: FlightPlanTemplateVersionWaypoint[];
}
