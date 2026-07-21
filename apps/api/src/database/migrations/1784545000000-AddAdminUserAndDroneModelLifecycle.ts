import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAdminUserAndDroneModelLifecycle1784545000000 implements MigrationInterface {
  name = 'AddAdminUserAndDroneModelLifecycle1784545000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users ADD archived_at DATETIME(3) NULL AFTER status');
    await queryRunner.query(
      "ALTER TABLE drone_models MODIFY status ENUM('DRAFT','ACTIVE','INACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE'",
    );
    await queryRunner.query(
      'ALTER TABLE drone_models ADD effective_at DATETIME(3) NULL AFTER status, ADD published_at DATETIME(3) NULL AFTER effective_at',
    );
    await queryRunner.query(
      "ALTER TABLE audit_logs MODIFY action ENUM('USER_STATUS_CHANGED','USER_LOCKED','USER_UNLOCKED','USER_ARCHIVED','DRONE_MODEL_CREATED','DRONE_MODEL_DRAFT_CREATED','DRONE_MODEL_DRAFT_UPDATED','DRONE_MODEL_VERSION_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_ARCHIVED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED') NOT NULL",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE audit_logs MODIFY action ENUM('USER_STATUS_CHANGED','DRONE_MODEL_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_ARCHIVED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED') NOT NULL",
    );
    await queryRunner.query(
      'ALTER TABLE drone_models DROP COLUMN published_at, DROP COLUMN effective_at',
    );
    await queryRunner.query(
      "ALTER TABLE drone_models MODIFY status ENUM('ACTIVE','INACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE'",
    );
    await queryRunner.query('ALTER TABLE users DROP COLUMN archived_at');
  }
}
