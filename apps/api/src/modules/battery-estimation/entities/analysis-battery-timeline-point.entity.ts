import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

@Entity({ name: 'analysis_battery_timeline_points' })
@Index('uq_analysis_battery_timeline_analysis_key', ['flightAnalysisId', 'timelineKey'], {
  unique: true,
})
@Index('uq_analysis_battery_timeline_analysis_order', ['flightAnalysisId', 'eventOrder'], {
  unique: true,
})
@Index('idx_analysis_battery_timeline_analysis_elapsed', [
  'flightAnalysisId',
  'cumulativeElapsedSeconds',
])
export class AnalysisBatteryTimelinePoint {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({ name: 'timeline_key', type: 'char', length: 64 })
  public timelineKey!: string;

  @Column({ name: 'event_order', type: 'int', unsigned: true })
  public eventOrder!: number;

  @Column({
    name: 'event_type',
    type: 'enum',
    enum: [
      'MISSION_START',
      'WAYPOINT_ARRIVAL',
      'WAYPOINT_HOVER_COMPLETE',
      'RETURN_HOME_START',
      'RETURN_HOME_COMPLETE',
      'MISSION_COMPLETE',
    ],
  })
  public eventType!: string;

  @Column({ name: 'segment_index', type: 'int', unsigned: true, nullable: true })
  public segmentIndex!: number | null;

  @Column({ name: 'segment_type', type: 'enum', enum: ['OUTBOUND', 'RETURN_HOME'], nullable: true })
  public segmentType!: 'OUTBOUND' | 'RETURN_HOME' | null;

  @Column({ name: 'waypoint_type', type: 'enum', enum: WaypointType, nullable: true })
  public waypointType!: WaypointType | null;

  @Column({ name: 'waypoint_order', type: 'int', unsigned: true, nullable: true })
  public waypointOrder!: number | null;

  @Column({ name: 'cumulative_elapsed_seconds', type: 'decimal', precision: 14, scale: 6 })
  public cumulativeElapsedSeconds!: string;

  @Column({ name: 'cumulative_distance_meters', type: 'decimal', precision: 14, scale: 6 })
  public cumulativeDistanceMeters!: string;

  @Column({
    name: 'lower_cumulative_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
  })
  public lowerCumulativeConsumptionFraction!: string;

  @Column({
    name: 'expected_cumulative_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
  })
  public expectedCumulativeConsumptionFraction!: string;

  @Column({
    name: 'upper_cumulative_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
  })
  public upperCumulativeConsumptionFraction!: string;

  @Column({ name: 'lower_remaining_fraction', type: 'decimal', precision: 18, scale: 9 })
  public lowerRemainingFraction!: string;

  @Column({ name: 'expected_remaining_fraction', type: 'decimal', precision: 18, scale: 9 })
  public expectedRemainingFraction!: string;

  @Column({ name: 'upper_remaining_fraction', type: 'decimal', precision: 18, scale: 9 })
  public upperRemainingFraction!: string;

  @Column({
    name: 'lower_remaining_milliamp_hours',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
  })
  public lowerRemainingMilliampHours!: string | null;

  @Column({
    name: 'expected_remaining_milliamp_hours',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
  })
  public expectedRemainingMilliampHours!: string | null;

  @Column({
    name: 'upper_remaining_milliamp_hours',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
  })
  public upperRemainingMilliampHours!: string | null;

  @Column({ name: 'latitude', type: 'decimal', precision: 10, scale: 7, nullable: true })
  public latitude!: string | null;

  @Column({ name: 'longitude', type: 'decimal', precision: 10, scale: 7, nullable: true })
  public longitude!: string | null;

  @Column({
    name: 'location',
    type: 'point',
    spatialFeatureType: 'Point',
    srid: 4326,
    nullable: true,
  })
  public location!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightAnalysis, (analysis) => analysis.batteryTimelinePoints, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
}
