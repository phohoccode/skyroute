import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightAnalysis } from './flight-analysis.entity';

export const terrainSampleStatuses = ['SUCCESS', 'NO_DATA', 'FAILED', 'UNSUPPORTED'] as const;
export type TerrainSampleStatus = (typeof terrainSampleStatuses)[number];

@Entity({ name: 'analysis_terrain_samples' })
@Index('uq_analysis_terrain_samples_analysis_sample_key', ['flightAnalysisId', 'sampleKey'], {
  unique: true,
})
@Index('idx_analysis_terrain_samples_analysis_route_order', [
  'flightAnalysisId',
  'cumulativeDistanceMeters',
])
export class AnalysisTerrainSample {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({ name: 'sample_key', type: 'char', length: 64 })
  public sampleKey!: string;

  @Column({ name: 'segment_index', type: 'int', unsigned: true })
  public segmentIndex!: number;

  @Column({ name: 'segment_type', type: 'enum', enum: ['OUTBOUND', 'RETURN_HOME'] })
  public segmentType!: 'OUTBOUND' | 'RETURN_HOME';

  @Column({
    name: 'occurrence_type',
    type: 'enum',
    enum: ['HOME', 'RETURN_HOME', 'SEGMENT_INTERMEDIATE', 'WAYPOINT_BOUNDARY'],
  })
  public occurrenceType!: 'HOME' | 'RETURN_HOME' | 'SEGMENT_INTERMEDIATE' | 'WAYPOINT_BOUNDARY';

  @Column({ name: 'latitude', type: 'decimal', precision: 10, scale: 7 })
  public latitude!: string;

  @Column({ name: 'longitude', type: 'decimal', precision: 10, scale: 7 })
  public longitude!: string;

  @Column({ name: 'location', type: 'point', spatialFeatureType: 'Point', srid: 4326 })
  public location!: string;

  @Column({ name: 'cumulative_distance_meters', type: 'decimal', precision: 14, scale: 3 })
  public cumulativeDistanceMeters!: string;

  @Column({ name: 'distance_along_segment_meters', type: 'decimal', precision: 14, scale: 3 })
  public distanceAlongSegmentMeters!: string;

  @Column({
    name: 'terrain_elevation_meters',
    type: 'decimal',
    precision: 12,
    scale: 3,
    nullable: true,
  })
  public terrainElevationMeters!: string | null;

  @Column({
    name: 'planned_altitude_meters',
    type: 'decimal',
    precision: 12,
    scale: 3,
    nullable: true,
  })
  public plannedAltitudeMeters!: string | null;

  @Column({ name: 'clearance_meters', type: 'decimal', precision: 12, scale: 3, nullable: true })
  public clearanceMeters!: string | null;

  @Column({ type: 'enum', enum: terrainSampleStatuses })
  public status!: TerrainSampleStatus;

  @Column({ name: 'provider_name', type: 'varchar', length: 80 })
  public providerName!: string;

  @Column({ name: 'provider_version', type: 'varchar', length: 80 })
  public providerVersion!: string;

  @Column({ name: 'vertical_datum', type: 'varchar', length: 40 })
  public verticalDatum!: string;

  @Column({
    name: 'horizontal_resolution_meters',
    type: 'decimal',
    precision: 12,
    scale: 3,
    nullable: true,
  })
  public horizontalResolutionMeters!: string | null;

  @Column({ name: 'source_metadata', type: 'json' })
  public sourceMetadata!: Record<string, unknown>;

  @Column({ name: 'fetched_at', type: 'datetime', precision: 3, nullable: true })
  public fetchedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightAnalysis, (analysis) => analysis.terrainSamples, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
}
