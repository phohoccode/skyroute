import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWaypointValidationConstraints1784525000000 implements MigrationInterface {
  name = 'AddWaypointValidationConstraints1784525000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `waypoints` ADD CONSTRAINT `chk_waypoints_altitude_meters_maximum` CHECK (`altitude_meters` <= 10000), ADD CONSTRAINT `chk_waypoints_speed_mps_maximum` CHECK (`speed_mps` <= 200), ADD CONSTRAINT `chk_waypoints_hover_seconds_maximum` CHECK (`hover_seconds` <= 86400), ADD CONSTRAINT `chk_waypoints_home_type_order` CHECK ((`type` = 'HOME' AND `order` = 0) OR (`type` = 'WAYPOINT' AND `order` > 0))",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `waypoints` DROP CHECK `chk_waypoints_home_type_order`, DROP CHECK `chk_waypoints_hover_seconds_maximum`, DROP CHECK `chk_waypoints_speed_mps_maximum`, DROP CHECK `chk_waypoints_altitude_meters_maximum`',
    );
  }
}
