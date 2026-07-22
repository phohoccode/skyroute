import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { CreateFlightPlanDomainSchema1784523000000 } from '@api/database/migrations/1784523000000-CreateFlightPlanDomainSchema';
import { AddFlightPlanRouteVersion1784524000000 } from '@api/database/migrations/1784524000000-AddFlightPlanRouteVersion';
import { AddWaypointValidationConstraints1784525000000 } from '@api/database/migrations/1784525000000-AddWaypointValidationConstraints';
import { AddFlightPlanRouteGeometry1784526000000 } from '@api/database/migrations/1784526000000-AddFlightPlanRouteGeometry';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import {
  FlightPlanStatus,
  WaypointType,
} from '@api/modules/flight-plans/entities/flight-plan.enums';
import { Waypoint } from '@api/modules/flight-plans/entities/waypoint.entity';

describe('flight plan domain schema metadata', () => {
  const metadata = getMetadataArgsStorage();

  it('defines owned flight plans with the documented state enum and indexes', () => {
    const table = metadata.tables.find((item) => item.target === FlightPlan);
    const status = metadata
      .filterColumns(FlightPlan)
      .find((item) => item.propertyName === 'status');
    const owner = metadata
      .filterRelations(FlightPlan)
      .find((item) => item.propertyName === 'owner');
    const ownerScheduledIndex = metadata
      .filterIndices(FlightPlan)
      .find((item) => item.name === 'idx_flight_plans_owner_archived_scheduled_id');
    const ownerStatusScheduledIndex = metadata
      .filterIndices(FlightPlan)
      .find((item) => item.name === 'idx_flight_plans_owner_status_archived_scheduled_id');
    const routeVersion = metadata
      .filterColumns(FlightPlan)
      .find((item) => item.propertyName === 'routeVersion');
    const routeGeometry = metadata
      .filterColumns(FlightPlan)
      .find((item) => item.propertyName === 'routeGeometry');

    expect(table?.name).toBe('flight_plans');
    expect(Object.values(FlightPlanStatus)).toEqual([
      'DRAFT',
      'ANALYZING',
      'ANALYZED',
      'ANALYSIS_FAILED',
      'READY',
      'COMPLETED',
      'CANCELLED',
    ]);
    expect(status?.options).toMatchObject({
      default: FlightPlanStatus.DRAFT,
      enum: FlightPlanStatus,
      type: 'enum',
    });
    expect(owner?.options).toMatchObject({ onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
    expect(ownerScheduledIndex).toMatchObject({
      columns: ['ownerId', 'archivedAt', 'scheduledAt', 'id'],
    });
    expect(ownerStatusScheduledIndex).toMatchObject({
      columns: ['ownerId', 'status', 'archivedAt', 'scheduledAt', 'id'],
    });
    expect(routeVersion?.options).toMatchObject({ default: 0, type: 'int', unsigned: true });
    expect(routeGeometry?.options).toMatchObject({
      nullable: true,
      spatialFeatureType: 'LineString',
      srid: 4326,
      type: 'linestring',
    });
  });

  it('defines a SRID 4326 waypoint with a unique plan/order constraint', () => {
    const geometry = metadata
      .filterColumns(Waypoint)
      .find((item) => item.propertyName === 'geometry');
    const flightPlan = metadata
      .filterRelations(Waypoint)
      .find((item) => item.propertyName === 'flightPlan');
    const uniqueOrder = metadata
      .filterIndices(Waypoint)
      .find((item) => item.name === 'uq_waypoints_flight_plan_id_order');

    expect(Object.values(WaypointType)).toEqual(['HOME', 'WAYPOINT']);
    expect(geometry?.options).toMatchObject({
      spatialFeatureType: 'Point',
      srid: 4326,
      type: 'point',
    });
    expect(flightPlan?.options).toMatchObject({ onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
    expect(uniqueOrder).toMatchObject({
      columns: ['flightPlanId', 'order'],
      unique: true,
    });
  });

  it('creates and rolls back InnoDB tables with restrictive foreign keys and spatial geometry', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new CreateFlightPlanDomainSchema1784523000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');

    expect(schema).toContain('CREATE TABLE `flight_plans`');
    expect(schema).toContain('CREATE TABLE `waypoints`');
    expect(schema).toContain('POINT SRID 4326 NOT NULL');
    expect(schema).toContain('uq_waypoints_flight_plan_id_order');
    expect(schema).toContain('fk_flight_plans_owner_id');
    expect(schema).toContain('fk_flight_plans_user_drone_id');
    expect(schema).toContain('fk_flight_plans_battery_id');
    expect(schema).toContain('fk_waypoints_flight_plan_id');
    expect(schema).toContain('ON DELETE RESTRICT ON UPDATE RESTRICT');
    expect(schema).toContain('ENGINE=InnoDB');
    expect(schema).toContain('utf8mb4_0900_ai_ci');

    await migration.down(queryRunner);
    expect(queries.slice(-2)).toEqual(['DROP TABLE `waypoints`', 'DROP TABLE `flight_plans`']);
  });

  it('adds a non-null zero-based route version with a rollback path', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanRouteVersion1784524000000();

    await migration.up(queryRunner);
    await migration.down(queryRunner);

    expect(queries).toEqual([
      expect.stringContaining('ADD COLUMN `route_version` INT UNSIGNED NOT NULL DEFAULT 0'),
      'ALTER TABLE `flight_plans` DROP COLUMN `route_version`',
    ]);
  });

  it('adds and rolls back database route-validation constraints', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddWaypointValidationConstraints1784525000000();

    await migration.up(queryRunner);
    await migration.down(queryRunner);

    expect(queries[0]).toContain('chk_waypoints_home_type_order');
    expect(queries[0]).toContain('`speed_mps` <= 200');
    expect(queries[1]).toContain('DROP CHECK `chk_waypoints_home_type_order`');
  });

  it('adds a nullable SRID 4326 outbound route geometry and backfills complete routes', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanRouteGeometry1784526000000();

    await migration.up(queryRunner);
    await migration.down(queryRunner);

    expect(queries[0]).toContain('`route_geometry` LINESTRING SRID 4326 NULL');
    expect(queries[1]).toContain("ST_AsText(`geometry`, 'axis-order=long-lat')");
    expect(queries.at(-1)).toBe('ALTER TABLE `flight_plans` DROP COLUMN `route_geometry`');
  });
});
