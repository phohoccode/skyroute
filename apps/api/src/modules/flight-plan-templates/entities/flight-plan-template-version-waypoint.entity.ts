import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

import { FlightPlanTemplateVersion } from './flight-plan-template-version.entity';
import { FlightPlanTemplatePoiType } from './flight-plan-template.enums';

@Entity({ name: 'flight_plan_template_version_waypoints' })
@Index('uq_flight_plan_template_version_waypoints_version_order', ['versionId', 'order'], {
  unique: true,
})
export class FlightPlanTemplateVersionWaypoint {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'version_id', type: 'bigint', unsigned: true })
  public versionId!: string;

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

  @Column({ name: 'poi_type', type: 'enum', enum: FlightPlanTemplatePoiType, nullable: true })
  public poiType!: FlightPlanTemplatePoiType | null;

  @Column({ name: 'poi_title', type: 'varchar', length: 160, nullable: true })
  public poiTitle!: string | null;

  @Column({ name: 'poi_description', type: 'varchar', length: 1000, nullable: true })
  public poiDescription!: string | null;

  @ManyToOne(() => FlightPlanTemplateVersion, (version) => version.waypoints, {
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'version_id', referencedColumnName: 'id' })
  public version!: FlightPlanTemplateVersion;
}
