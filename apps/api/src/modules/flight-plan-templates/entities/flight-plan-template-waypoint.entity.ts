import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

import { FlightPlanTemplate } from './flight-plan-template.entity';

@Entity({ name: 'flight_plan_template_waypoints' })
@Index('uq_flight_plan_template_waypoints_template_order', ['templateId', 'order'], {
  unique: true,
})
export class FlightPlanTemplateWaypoint {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true })
  public templateId!: string;

  @Column({ name: 'order', type: 'int', unsigned: true })
  public order!: number;

  @Column({ type: 'point', spatialFeatureType: 'Point', srid: 4326 })
  public geometry!: string;

  @Column({ name: 'altitude_meters', type: 'decimal', precision: 10, scale: 3 })
  public altitudeMeters!: string;

  @Column({ name: 'speed_mps', type: 'decimal', precision: 10, scale: 3 })
  public speedMps!: string;

  @Column({ name: 'hover_seconds', type: 'decimal', precision: 10, scale: 2 })
  public hoverSeconds!: string;

  @Column({ type: 'enum', enum: WaypointType })
  public type!: WaypointType;

  @ManyToOne(() => FlightPlanTemplate, (template) => template.waypoints, {
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'template_id', referencedColumnName: 'id' })
  public template!: FlightPlanTemplate;
}
