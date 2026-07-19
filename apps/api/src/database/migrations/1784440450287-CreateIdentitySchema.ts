import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIdentitySchema1784440450287 implements MigrationInterface {
  name = 'CreateIdentitySchema1784440450287';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`users\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`email\` VARCHAR(320) NOT NULL,
        \`password_hash\` VARCHAR(255) NOT NULL,
        \`display_name\` VARCHAR(120) NOT NULL,
        \`role\` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
        \`status\` ENUM('ACTIVE', 'LOCKED', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
        \`last_login_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        \`deleted_at\` DATETIME(3) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_users_email\` (\`email\`),
        KEY \`idx_users_status\` (\`status\`),
        CONSTRAINT \`chk_users_role\` CHECK (\`role\` IN ('USER', 'ADMIN')),
        CONSTRAINT \`chk_users_status\` CHECK (\`status\` IN ('ACTIVE', 'LOCKED', 'ARCHIVED'))
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`refresh_token_sessions\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`user_id\` BIGINT UNSIGNED NOT NULL,
        \`token_hash\` VARCHAR(255) NOT NULL,
        \`expires_at\` DATETIME(3) NOT NULL,
        \`revoked_at\` DATETIME(3) NULL,
        \`device_metadata\` JSON NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_refresh_token_sessions_token_hash\` (\`token_hash\`),
        KEY \`idx_refresh_token_sessions_user_id\` (\`user_id\`),
        KEY \`idx_refresh_token_sessions_expires_at\` (\`expires_at\`),
        CONSTRAINT \`fk_refresh_token_sessions_user_id\`
          FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`refresh_token_sessions\`');
    await queryRunner.query('DROP TABLE \`users\`');
  }
}
