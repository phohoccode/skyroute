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

@Entity({ name: 'risk_findings' })
@Index('idx_risk_findings_flight_analysis_id', ['flightAnalysisId'])
@Index('idx_risk_findings_severity', ['severity'])
@Index('idx_risk_findings_is_blocker', ['isBlocker'])
@Index('idx_risk_findings_analysis_segment_id', ['analysisSegmentId'])
export class RiskFinding {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({ name: 'analysis_segment_id', type: 'bigint', unsigned: true, nullable: true })
  public analysisSegmentId!: string | null;

  @Column({ type: 'varchar', length: 100 })
  public code!: string;

  @Column({ type: 'enum', enum: RiskFindingSeverity })
  public severity!: RiskFindingSeverity;

  @Column({ name: 'is_blocker', type: 'boolean', default: false })
  public isBlocker!: boolean;

  @Column({ type: 'text' })
  public message!: string;

  @Column({ type: 'text', nullable: true })
  public recommendation!: string | null;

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
}
