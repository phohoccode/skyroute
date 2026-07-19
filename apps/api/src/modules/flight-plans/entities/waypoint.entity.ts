import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { FlightPlan } from './flight-plan.entity';
import { WaypointType } from './flight-plan.enums';

@Entity({ name: 'waypoints' })
@Index('uq_waypoints_flight_plan_id_order', ['flightPlanId', 'order'], { unique: true })
export class Waypoint {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_plan_id', type: 'bigint', unsigned: true })
  public flightPlanId!: string;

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

  @ManyToOne(() => FlightPlan, (flightPlan) => flightPlan.waypoints, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_plan_id', referencedColumnName: 'id' })
  public flightPlan!: FlightPlan;
}
