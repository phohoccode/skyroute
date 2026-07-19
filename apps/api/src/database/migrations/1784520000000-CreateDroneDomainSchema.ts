import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDroneDomainSchema1784520000000 implements MigrationInterface {
  name = 'CreateDroneDomainSchema1784520000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`drone_models\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`manufacturer\` VARCHAR(120) NOT NULL,
        \`model_name\` VARCHAR(120) NOT NULL,
        \`weight_kg\` DECIMAL(10,3) NOT NULL,
        \`cruise_speed_mps\` DECIMAL(10,3) NOT NULL,
        \`max_speed_mps\` DECIMAL(10,3) NOT NULL,
        \`max_wind_speed_mps\` DECIMAL(10,3) NOT NULL,
        \`nominal_flight_minutes\` DECIMAL(10,2) NOT NULL,
        \`version\` INT UNSIGNED NOT NULL,
        \`status\` ENUM('ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
        \`archived_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_drone_models_manufacturer_model_name_version\` (\`manufacturer\`, \`model_name\`, \`version\`),
        KEY \`idx_drone_models_status_archived_at\` (\`status\`, \`archived_at\`),
        CONSTRAINT \`chk_drone_models_weight_kg\` CHECK (\`weight_kg\` > 0),
        CONSTRAINT \`chk_drone_models_cruise_speed_mps\` CHECK (\`cruise_speed_mps\` > 0),
        CONSTRAINT \`chk_drone_models_max_speed_mps\` CHECK (\`max_speed_mps\` > 0),
        CONSTRAINT \`chk_drone_models_max_wind_speed_mps\` CHECK (\`max_wind_speed_mps\` >= 0),
        CONSTRAINT \`chk_drone_models_nominal_flight_minutes\` CHECK (\`nominal_flight_minutes\` > 0),
        CONSTRAINT \`chk_drone_models_version\` CHECK (\`version\` > 0)
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`user_drones\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`owner_id\` BIGINT UNSIGNED NOT NULL,
        \`drone_model_id\` BIGINT UNSIGNED NULL,
        \`display_name\` VARCHAR(120) NOT NULL,
        \`is_custom_configuration\` BOOLEAN NOT NULL DEFAULT FALSE,
        \`custom_specs\` JSON NULL,
        \`status\` ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
        \`archived_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_user_drones_owner_id\` (\`owner_id\`),
        KEY \`idx_user_drones_drone_model_id\` (\`drone_model_id\`),
        KEY \`idx_user_drones_archived_at\` (\`archived_at\`),
        CONSTRAINT \`chk_user_drones_model_or_custom\`
          CHECK (\`is_custom_configuration\` = TRUE OR \`drone_model_id\` IS NOT NULL),
        CONSTRAINT \`fk_user_drones_owner_id\`
          FOREIGN KEY (\`owner_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_user_drones_drone_model_id\`
          FOREIGN KEY (\`drone_model_id\`) REFERENCES \`drone_models\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`batteries\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`user_drone_id\` BIGINT UNSIGNED NOT NULL,
        \`name\` VARCHAR(120) NOT NULL,
        \`capacity\` DECIMAL(12,3) NOT NULL,
        \`health_percent\` DECIMAL(5,2) NOT NULL DEFAULT 100.00,
        \`cycle_count\` INT UNSIGNED NULL,
        \`status\` ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
        \`archived_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_batteries_user_drone_id\` (\`user_drone_id\`),
        KEY \`idx_batteries_archived_at\` (\`archived_at\`),
        CONSTRAINT \`chk_batteries_capacity\` CHECK (\`capacity\` > 0),
        CONSTRAINT \`chk_batteries_health_percent\` CHECK (\`health_percent\` >= 0 AND \`health_percent\` <= 100),
        CONSTRAINT \`fk_batteries_user_drone_id\`
          FOREIGN KEY (\`user_drone_id\`) REFERENCES \`user_drones\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`batteries\`');
    await queryRunner.query('DROP TABLE \`user_drones\`');
    await queryRunner.query('DROP TABLE \`drone_models\`');
  }
}
