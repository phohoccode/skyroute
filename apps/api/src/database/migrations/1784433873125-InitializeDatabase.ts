import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitializeDatabase1784433873125 implements MigrationInterface {
  name = 'InitializeDatabase1784433873125';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `typeorm_migrations` ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci',
    );
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
