import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRestrictedZoneSchema1784531000000 implements MigrationInterface {
  name = 'CreateRestrictedZoneSchema1784531000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      [
        'CREATE TABLE `restricted_zones` (',
        '`id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,',
        '`source_name` VARCHAR(160) NOT NULL,',
        '`source_zone_id` VARCHAR(160) NOT NULL,',
        '`source_version` INT UNSIGNED NOT NULL,',
        '`name` VARCHAR(160) NOT NULL,',
        '`description` TEXT NULL,',
        '`geometry` MULTIPOLYGON SRID 4326 NOT NULL,',
        "`zone_type` ENUM('PROHIBITED', 'WARNING') NOT NULL,",
        "`severity` ENUM('INFO', 'WARNING', 'CRITICAL') NOT NULL,",
        "`status` ENUM('ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',",
        '`valid_from` DATETIME(3) NOT NULL,',
        '`valid_until` DATETIME(3) NULL,',
        '`source_reference` VARCHAR(2048) NULL,',
        '`source_license` VARCHAR(512) NULL,',
        '`source_issued_at` DATETIME(3) NULL,',
        '`fetched_at` DATETIME(3) NOT NULL,',
        '`imported_at` DATETIME(3) NOT NULL,',
        '`archived_at` DATETIME(3) NULL,',
        '`row_version` INT UNSIGNED NOT NULL DEFAULT 1,',
        '`created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),',
        '`updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),',
        'PRIMARY KEY (`id`),',
        'UNIQUE KEY `uq_restricted_zones_source_name_source_zone_id_source_version`',
        '(`source_name`, `source_zone_id`, `source_version`),',
        'KEY `idx_restricted_zones_status_valid_from_valid_until`',
        '(`status`, `valid_from`, `valid_until`),',
        'SPATIAL INDEX `idx_restricted_zones_geometry` (`geometry`),',
        'CONSTRAINT `chk_restricted_zones_name` CHECK (CHAR_LENGTH(TRIM(`name`)) > 0),',
        'CONSTRAINT `chk_restricted_zones_source_name`',
        'CHECK (CHAR_LENGTH(TRIM(`source_name`)) > 0),',
        'CONSTRAINT `chk_restricted_zones_source_zone_id`',
        'CHECK (CHAR_LENGTH(TRIM(`source_zone_id`)) > 0),',
        'CONSTRAINT `chk_restricted_zones_source_version` CHECK (`source_version` > 0),',
        'CONSTRAINT `chk_restricted_zones_validity`',
        'CHECK (`valid_until` IS NULL OR `valid_until` > `valid_from`),',
        'CONSTRAINT `chk_restricted_zones_archive_status`',
        "CHECK ((`status` = 'ARCHIVED' AND `archived_at` IS NOT NULL)",
        "OR (`status` IN ('ACTIVE', 'INACTIVE') AND `archived_at` IS NULL))",
        ') ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci',
      ].join('\n'),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `restricted_zones`');
  }
}
