import type { MigrationInterface, QueryRunner } from 'typeorm';

const expandedAuditActions =
  "ENUM('USER_STATUS_CHANGED','USER_LOCKED','USER_UNLOCKED','USER_ARCHIVED','DRONE_MODEL_CREATED','DRONE_MODEL_DRAFT_CREATED','DRONE_MODEL_DRAFT_UPDATED','DRONE_MODEL_VERSION_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_DRAFT_CREATED','RESTRICTED_ZONE_DRAFT_UPDATED','RESTRICTED_ZONE_PUBLISHED','RESTRICTED_ZONE_VERSION_CREATED','RESTRICTED_ZONE_ARCHIVED','RESTRICTED_ZONE_IMPORTED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED')";

const previousAuditActions =
  "ENUM('USER_STATUS_CHANGED','USER_LOCKED','USER_UNLOCKED','USER_ARCHIVED','DRONE_MODEL_CREATED','DRONE_MODEL_DRAFT_CREATED','DRONE_MODEL_DRAFT_UPDATED','DRONE_MODEL_VERSION_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_ARCHIVED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED')";

export class AddRestrictedZoneAdministration1784546000000 implements MigrationInterface {
  name = 'AddRestrictedZoneAdministration1784546000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `restricted_zones` DROP CHECK `chk_restricted_zones_archive_status`',
    );
    await queryRunner.query(
      "ALTER TABLE `restricted_zones` MODIFY `status` ENUM('DRAFT','ACTIVE','INACTIVE','ARCHIVED') NOT NULL DEFAULT 'DRAFT'",
    );
    await queryRunner.query(
      "UPDATE `restricted_zones` SET `status` = 'DRAFT' WHERE `status` = 'INACTIVE'",
    );
    await queryRunner.query(
      "ALTER TABLE `restricted_zones` MODIFY `status` ENUM('DRAFT','ACTIVE','ARCHIVED') NOT NULL DEFAULT 'DRAFT'",
    );
    await queryRunner.query(
      [
        'ALTER TABLE `restricted_zones`',
        'ADD `geometry_hash` CHAR(64) NULL AFTER `geometry`,',
        'ADD `geometry_summary` JSON NULL AFTER `geometry_hash`,',
        "ADD `metadata_version` VARCHAR(20) NOT NULL DEFAULT 'v1' AFTER `geometry_summary`,",
        'ADD `altitude_floor_m` DECIMAL(10,2) NULL AFTER `valid_until`,',
        'ADD `altitude_ceiling_m` DECIMAL(10,2) NULL AFTER `altitude_floor_m`,',
        'ADD `published_at` DATETIME(3) NULL AFTER `archived_at`',
      ].join(' '),
    );
    await queryRunner.query(
      [
        'UPDATE `restricted_zones` SET',
        '`geometry_hash` = LOWER(SHA2(ST_AsWKB(`geometry`), 256)),',
        "`geometry_summary` = JSON_OBJECT('type', 'MultiPolygon', 'srid', 4326, 'validatorVersion', 'legacy-v1')",
        'WHERE `geometry_hash` IS NULL',
      ].join(' '),
    );
    await queryRunner.query(
      'ALTER TABLE `restricted_zones` MODIFY `geometry_hash` CHAR(64) NOT NULL, MODIFY `geometry_summary` JSON NOT NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `restricted_zones` ADD KEY `idx_restricted_zones_geometry_hash` (`geometry_hash`)',
    );
    await queryRunner.query(
      'ALTER TABLE `restricted_zones` ADD CONSTRAINT `chk_restricted_zones_altitude` CHECK (`altitude_floor_m` IS NULL OR `altitude_ceiling_m` IS NULL OR `altitude_floor_m` <= `altitude_ceiling_m`)',
    );
    await queryRunner.query(
      "ALTER TABLE `restricted_zones` ADD CONSTRAINT `chk_restricted_zones_archive_status` CHECK ((`status` = 'ARCHIVED' AND `archived_at` IS NOT NULL) OR (`status` IN ('DRAFT','ACTIVE') AND `archived_at` IS NULL))",
    );
    await queryRunner.query(
      `ALTER TABLE \`audit_logs\` MODIFY \`action\` ${expandedAuditActions} NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`audit_logs\` MODIFY \`action\` ${previousAuditActions} NOT NULL`,
    );
    await queryRunner.query(
      'ALTER TABLE `restricted_zones` DROP CHECK `chk_restricted_zones_archive_status`, DROP CHECK `chk_restricted_zones_altitude`, DROP INDEX `idx_restricted_zones_geometry_hash`',
    );
    await queryRunner.query(
      "ALTER TABLE `restricted_zones` MODIFY `status` ENUM('DRAFT','ACTIVE','INACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE'",
    );
    await queryRunner.query(
      "UPDATE `restricted_zones` SET `status` = 'INACTIVE' WHERE `status` = 'DRAFT'",
    );
    await queryRunner.query(
      "ALTER TABLE `restricted_zones` MODIFY `status` ENUM('ACTIVE','INACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE'",
    );
    await queryRunner.query(
      'ALTER TABLE `restricted_zones` DROP COLUMN `published_at`, DROP COLUMN `altitude_ceiling_m`, DROP COLUMN `altitude_floor_m`, DROP COLUMN `metadata_version`, DROP COLUMN `geometry_summary`, DROP COLUMN `geometry_hash`',
    );
    await queryRunner.query(
      "ALTER TABLE `restricted_zones` ADD CONSTRAINT `chk_restricted_zones_archive_status` CHECK ((`status` = 'ARCHIVED' AND `archived_at` IS NOT NULL) OR (`status` IN ('ACTIVE','INACTIVE') AND `archived_at` IS NULL))",
    );
  }
}
