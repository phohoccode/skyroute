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
  ProviderCoverageMetadata,
  ProviderQualityMetadata,
} from '@api/modules/analyses/analysis-snapshot.contract';

import { ProviderFreshnessStatus } from './analysis.enums';
import { AnalysisProviderType } from './analysis.enums';
import { FlightAnalysis } from './flight-analysis.entity';

@Entity({ name: 'analysis_provider_snapshots' })
@Index('idx_analysis_provider_snapshots_flight_analysis_id', ['flightAnalysisId'])
@Index('idx_analysis_provider_snapshots_provider_name', ['providerName'])
@Index('idx_analysis_provider_snapshots_expires_at', ['expiresAt'])
@Index(
  'uq_analysis_provider_snapshots_analysis_provider_source',
  ['flightAnalysisId', 'providerType', 'sourceKey'],
  { unique: true },
)
export class AnalysisProviderSnapshot {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({
    name: 'provider_type',
    type: 'enum',
    enum: AnalysisProviderType,
    default: AnalysisProviderType.FOUNDATION,
  })
  public providerType!: AnalysisProviderType;

  @Column({ name: 'provider_name', type: 'varchar', length: 80 })
  public providerName!: string;

  @Column({ name: 'provider_version', type: 'varchar', length: 80, nullable: true })
  public providerVersion!: string | null;

  @Column({ name: 'source_version', type: 'varchar', length: 160, nullable: true })
  public sourceVersion!: string | null;

  @Column({ name: 'source_key', type: 'char', length: 64, nullable: true })
  public sourceKey!: string | null;

  @Column({ name: 'data_version', type: 'varchar', length: 160, nullable: true })
  public dataVersion!: string | null;

  @Column({ name: 'fetched_at', type: 'datetime', precision: 3, nullable: true })
  public fetchedAt!: Date | null;

  @Column({ name: 'valid_at', type: 'datetime', precision: 3, nullable: true })
  public validAt!: Date | null;

  @Column({ name: 'forecast_at', type: 'datetime', precision: 3, nullable: true })
  public forecastAt!: Date | null;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3, nullable: true })
  public expiresAt!: Date | null;

  @Column({ name: 'freshness_status', type: 'enum', enum: ProviderFreshnessStatus })
  public freshnessStatus!: ProviderFreshnessStatus;

  @Column({ name: 'quality_metadata', type: 'json', nullable: true })
  public qualityMetadata!: ProviderQualityMetadata | null;

  @Column({ name: 'coverage_metadata', type: 'json', nullable: true })
  public coverageMetadata!: ProviderCoverageMetadata | null;

  @Column({ name: 'request_reference_id', type: 'varchar', length: 160, nullable: true })
  public requestReferenceId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightAnalysis, (flightAnalysis) => flightAnalysis.providerSnapshots, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
}
