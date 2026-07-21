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

import { FlightAnalysis } from './flight-analysis.entity';

export enum WeatherSampleType {
  HOME = 'HOME',
  SEGMENT_MIDPOINT = 'SEGMENT_MIDPOINT',
  WAYPOINT = 'WAYPOINT',
}

export enum WeatherSampleStatus {
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  STALE_FALLBACK = 'STALE_FALLBACK',
  UNSUPPORTED = 'UNSUPPORTED',
  MISSING_FIELDS = 'MISSING_FIELDS',
}

@Entity({ name: 'analysis_weather_snapshots' })
@Index('uq_analysis_weather_snapshots_analysis_sample_key', ['flightAnalysisId', 'sampleKey'], {
  unique: true,
})
@Index('idx_analysis_weather_snapshots_analysis_target_at', ['flightAnalysisId', 'targetAt'])
export class AnalysisWeatherSnapshot {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;
  @Column({ name: 'sample_key', type: 'char', length: 64 }) public sampleKey!: string;
  @Column({ name: 'sample_type', type: 'enum', enum: WeatherSampleType })
  public sampleType!: WeatherSampleType;
  @Column({ name: 'segment_index', type: 'int', unsigned: true, nullable: true })
  public segmentIndex!: number | null;
  @Column({ name: 'waypoint_type', type: 'enum', enum: WaypointType, nullable: true })
  public waypointType!: WaypointType | null;
  @Column({ name: 'waypoint_order', type: 'int', unsigned: true, nullable: true })
  public waypointOrder!: number | null;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) public latitude!: string;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) public longitude!: string;
  @Column({ name: 'target_at', type: 'datetime', precision: 3 }) public targetAt!: Date;
  @Column({ name: 'status', type: 'enum', enum: WeatherSampleStatus })
  public status!: WeatherSampleStatus;
  @Column({ name: 'failure_code', type: 'varchar', length: 100, nullable: true })
  public failureCode!: string | null;
  @Column({ name: 'forecast_at', type: 'datetime', precision: 3, nullable: true })
  public forecastAt!: Date | null;
  @Column({ name: 'fetched_at', type: 'datetime', precision: 3, nullable: true })
  public fetchedAt!: Date | null;
  @Column({ name: 'expires_at', type: 'datetime', precision: 3, nullable: true })
  public expiresAt!: Date | null;
  @Column({ name: 'provider_name', type: 'varchar', length: 80 }) public providerName!: string;
  @Column({ name: 'provider_version', type: 'varchar', length: 80 })
  public providerVersion!: string;
  @Column({ name: 'cache_hit', type: 'boolean' }) public cacheHit!: boolean;
  @Column({ name: 'normalized_payload', type: 'json', nullable: true })
  public normalizedPayload!: Record<string, unknown> | null;
  @Column({ name: 'quality_metadata', type: 'json' }) public qualityMetadata!: Record<
    string,
    unknown
  >;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 }) public createdAt!: Date;
  @ManyToOne(() => FlightAnalysis, (analysis) => analysis.weatherSnapshots, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
}
