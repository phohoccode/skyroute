import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';

import {
  RestrictedZoneSeverity,
  RestrictedZoneStatus,
  RestrictedZoneType,
} from './restricted-zone.enums';

@Entity({ name: 'restricted_zones' })
@Index(
  'uq_restricted_zones_source_name_source_zone_id_source_version',
  ['sourceName', 'sourceZoneId', 'sourceVersion'],
  { unique: true },
)
@Index('idx_restricted_zones_status_valid_from_valid_until', ['status', 'validFrom', 'validUntil'])
@Index('idx_restricted_zones_geometry', ['geometry'], { spatial: true })
export class RestrictedZone {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'source_name', type: 'varchar', length: 160 })
  public sourceName!: string;

  @Column({ name: 'source_zone_id', type: 'varchar', length: 160 })
  public sourceZoneId!: string;

  @Column({ name: 'source_version', type: 'int', unsigned: true })
  public sourceVersion!: number;

  @Column({ type: 'varchar', length: 160 })
  public name!: string;

  @Column({ type: 'text', nullable: true })
  public description!: string | null;

  @Column({ type: 'multipolygon', spatialFeatureType: 'MultiPolygon', srid: 4326 })
  public geometry!: string;

  @Column({ name: 'geometry_hash', type: 'char', length: 64 })
  public geometryHash!: string;

  @Column({ name: 'geometry_summary', type: 'json' })
  public geometrySummary!: Record<string, unknown>;

  @Column({ name: 'metadata_version', type: 'varchar', length: 20, default: 'v1' })
  public metadataVersion!: string;

  @Column({ name: 'zone_type', type: 'enum', enum: RestrictedZoneType })
  public zoneType!: RestrictedZoneType;

  @Column({ type: 'enum', enum: RestrictedZoneSeverity })
  public severity!: RestrictedZoneSeverity;

  @Column({ type: 'enum', enum: RestrictedZoneStatus, default: RestrictedZoneStatus.ACTIVE })
  public status!: RestrictedZoneStatus;

  /** Validity uses [validFrom, validUntil): start inclusive, end exclusive. */
  @Column({ name: 'valid_from', type: 'datetime', precision: 3 })
  public validFrom!: Date;

  @Column({ name: 'valid_until', type: 'datetime', precision: 3, nullable: true })
  public validUntil!: Date | null;

  @Column({ name: 'altitude_floor_m', type: 'decimal', precision: 10, scale: 2, nullable: true })
  public altitudeFloorM!: string | null;

  @Column({ name: 'altitude_ceiling_m', type: 'decimal', precision: 10, scale: 2, nullable: true })
  public altitudeCeilingM!: string | null;

  @Column({ name: 'source_reference', type: 'varchar', length: 2048, nullable: true })
  public sourceReference!: string | null;

  @Column({ name: 'source_license', type: 'varchar', length: 512, nullable: true })
  public sourceLicense!: string | null;

  @Column({ name: 'source_issued_at', type: 'datetime', precision: 3, nullable: true })
  public sourceIssuedAt!: Date | null;

  @Column({ name: 'fetched_at', type: 'datetime', precision: 3 })
  public fetchedAt!: Date;

  @Column({ name: 'imported_at', type: 'datetime', precision: 3 })
  public importedAt!: Date;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @Column({ name: 'published_at', type: 'datetime', precision: 3, nullable: true })
  public publishedAt!: Date | null;

  @VersionColumn({ name: 'row_version', type: 'int', unsigned: true, default: 1 })
  public rowVersion!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;
}
