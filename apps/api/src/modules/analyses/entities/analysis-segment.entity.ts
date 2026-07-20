import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

import { AnalysisSegmentType } from './analysis.enums';
import { FlightAnalysis } from './flight-analysis.entity';

@Entity({ name: 'analysis_segments' })
@Index(
  'uq_analysis_segments_flight_analysis_id_segment_index',
  ['flightAnalysisId', 'segmentIndex'],
  {
    unique: true,
  },
)
@Index('idx_analysis_segments_flight_analysis_id', ['flightAnalysisId'])
export class AnalysisSegment {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({ name: 'segment_index', type: 'int', unsigned: true })
  public segmentIndex!: number;

  @Column({ type: 'enum', enum: AnalysisSegmentType })
  public type!: AnalysisSegmentType;

  @Column({ name: 'from_waypoint_type', type: 'enum', enum: WaypointType })
  public fromWaypointType!: WaypointType;

  @Column({ name: 'from_waypoint_order', type: 'int', unsigned: true })
  public fromWaypointOrder!: number;

  @Column({ name: 'from_latitude', type: 'decimal', precision: 10, scale: 7 })
  public fromLatitude!: string;

  @Column({ name: 'from_longitude', type: 'decimal', precision: 10, scale: 7 })
  public fromLongitude!: string;

  @Column({ name: 'from_altitude_meters', type: 'decimal', precision: 10, scale: 3 })
  public fromAltitudeMeters!: string;

  @Column({ name: 'to_waypoint_type', type: 'enum', enum: WaypointType })
  public toWaypointType!: WaypointType;

  @Column({ name: 'to_waypoint_order', type: 'int', unsigned: true })
  public toWaypointOrder!: number;

  @Column({ name: 'to_latitude', type: 'decimal', precision: 10, scale: 7 })
  public toLatitude!: string;

  @Column({ name: 'to_longitude', type: 'decimal', precision: 10, scale: 7 })
  public toLongitude!: string;

  @Column({ name: 'to_altitude_meters', type: 'decimal', precision: 10, scale: 3 })
  public toAltitudeMeters!: string;

  @Column({ name: 'distance_meters', type: 'decimal', precision: 14, scale: 3 })
  public distanceMeters!: string;

  @Column({ name: 'speed_mps', type: 'decimal', precision: 10, scale: 3 })
  public speedMps!: string;

  @Column({ name: 'speed_source', type: 'varchar', length: 40 })
  public speedSource!: string;

  @Column({ name: 'travel_seconds', type: 'decimal', precision: 14, scale: 3 })
  public travelSeconds!: string;

  @Column({ name: 'cumulative_distance_meters', type: 'decimal', precision: 14, scale: 3 })
  public cumulativeDistanceMeters!: string;

  @Column({ name: 'cumulative_elapsed_seconds', type: 'decimal', precision: 14, scale: 3 })
  public cumulativeElapsedSeconds!: string;

  @ManyToOne(() => FlightAnalysis, (flightAnalysis) => flightAnalysis.segments, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
}
