import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import type {
  RiskFindingLocationMetadata,
  RiskFindingSourceMetadata,
} from '@api/modules/analyses/analysis-snapshot.contract';

import { AnalysisSegment } from './analysis-segment.entity';
import { RiskFindingSeverity } from './analysis.enums';
import { FlightAnalysis } from './flight-analysis.entity';
import { RestrictedZone } from '@api/modules/restricted-zones/entities/restricted-zone.entity';

@Entity({ name: 'risk_findings' })
@Index('idx_risk_findings_flight_analysis_id', ['flightAnalysisId'])
@Index('idx_risk_findings_severity', ['severity'])
@Index('idx_risk_findings_is_blocker', ['isBlocker'])
@Index('idx_risk_findings_analysis_segment_id', ['analysisSegmentId'])
@Index('idx_risk_findings_restricted_zone_id', ['restrictedZoneId'])
@Index('uq_risk_findings_flight_analysis_id_finding_key', ['flightAnalysisId', 'findingKey'], {
  unique: true,
})
export class RiskFinding {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({ name: 'analysis_segment_id', type: 'bigint', unsigned: true, nullable: true })
  public analysisSegmentId!: string | null;

  @Column({ type: 'varchar', length: 100 })
  public code!: string;

  @Column({ name: 'finding_key', type: 'char', length: 64, nullable: true })
  public findingKey!: string | null;

  @Column({ name: 'finding_metadata_version', type: 'varchar', length: 32, nullable: true })
  public findingMetadataVersion!: string | null;

  @Column({ name: 'restricted_zone_id', type: 'bigint', unsigned: true, nullable: true })
  public restrictedZoneId!: string | null;

  @Column({ type: 'enum', enum: RiskFindingSeverity })
  public severity!: RiskFindingSeverity;

  @Column({ name: 'is_blocker', type: 'boolean', default: false })
  public isBlocker!: boolean;

  @Column({ type: 'text' })
  public message!: string;

  @Column({ type: 'text', nullable: true })
  public recommendation!: string | null;

  @Column({ name: 'distance_meters', type: 'decimal', precision: 14, scale: 3, nullable: true })
  public distanceMeters!: string | null;

  @Column({ name: 'source_metadata', type: 'json', nullable: true })
  public sourceMetadata!: RiskFindingSourceMetadata | null;

  @Column({
    name: 'location',
    type: 'point',
    spatialFeatureType: 'Point',
    srid: 4326,
    nullable: true,
  })
  public location!: string | null;

  @Column({ name: 'location_metadata', type: 'json', nullable: true })
  public locationMetadata!: RiskFindingLocationMetadata | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightAnalysis, (flightAnalysis) => flightAnalysis.findings, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;

  @ManyToOne(() => AnalysisSegment, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'analysis_segment_id', referencedColumnName: 'id' })
  public analysisSegment!: AnalysisSegment | null;

  @ManyToOne(() => RestrictedZone, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'restricted_zone_id', referencedColumnName: 'id' })
  public restrictedZone!: RestrictedZone | null;
}
