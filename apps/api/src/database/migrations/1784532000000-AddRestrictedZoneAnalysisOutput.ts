import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRestrictedZoneAnalysisOutput1784532000000 implements MigrationInterface {
  name = 'AddRestrictedZoneAnalysisOutput1784532000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_provider_snapshots\`
        ADD COLUMN \`provider_type\` ENUM('FOUNDATION', 'RESTRICTED_ZONES') NOT NULL DEFAULT 'FOUNDATION' AFTER \`flight_analysis_id\`,
        ADD COLUMN \`source_key\` CHAR(64) NULL AFTER \`source_version\`,
        ADD UNIQUE KEY \`uq_analysis_provider_snapshots_analysis_provider_source\` (\`flight_analysis_id\`, \`provider_type\`, \`source_key\`)
    `);
    await queryRunner.query(`
      ALTER TABLE \`risk_findings\`
        ADD COLUMN \`finding_key\` CHAR(64) NULL AFTER \`code\`,
        ADD COLUMN \`finding_metadata_version\` VARCHAR(32) NULL AFTER \`finding_key\`,
        ADD COLUMN \`restricted_zone_id\` BIGINT UNSIGNED NULL AFTER \`analysis_segment_id\`,
        ADD COLUMN \`distance_meters\` DECIMAL(14,3) NULL AFTER \`recommendation\`,
        ADD KEY \`idx_risk_findings_restricted_zone_id\` (\`restricted_zone_id\`),
        ADD UNIQUE KEY \`uq_risk_findings_flight_analysis_id_finding_key\` (\`flight_analysis_id\`, \`finding_key\`),
        ADD CONSTRAINT \`chk_risk_findings_distance_meters\` CHECK (\`distance_meters\` IS NULL OR \`distance_meters\` >= 0),
        ADD CONSTRAINT \`fk_risk_findings_restricted_zone_id\`
          FOREIGN KEY (\`restricted_zone_id\`) REFERENCES \`restricted_zones\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`risk_findings\`
        DROP FOREIGN KEY \`fk_risk_findings_restricted_zone_id\`,
        DROP CHECK \`chk_risk_findings_distance_meters\`,
        DROP INDEX \`uq_risk_findings_flight_analysis_id_finding_key\`,
        DROP INDEX \`idx_risk_findings_restricted_zone_id\`,
        DROP COLUMN \`distance_meters\`,
        DROP COLUMN \`restricted_zone_id\`,
        DROP COLUMN \`finding_metadata_version\`,
        DROP COLUMN \`finding_key\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_provider_snapshots\`
        DROP INDEX \`uq_analysis_provider_snapshots_analysis_provider_source\`,
        DROP COLUMN \`source_key\`,
        DROP COLUMN \`provider_type\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
  }
}
