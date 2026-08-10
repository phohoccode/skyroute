import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { AddFlightPlanTemplatePublishing1784554000000 } from '@api/database/migrations/1784554000000-AddFlightPlanTemplatePublishing';
import { AddFlightPlanTemplateDiscovery1784555000000 } from '@api/database/migrations/1784555000000-AddFlightPlanTemplateDiscovery';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplateVersionWaypoint } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version-waypoint.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

describe('flight plan template publishing schema', () => {
  it('maps lifecycle, immutable versions and version provenance', () => {
    const metadata = getMetadataArgsStorage();
    expect(metadata.tables.find((item) => item.target === FlightPlanTemplate)?.name).toBe(
      'flight_plan_templates',
    );
    expect(metadata.tables.find((item) => item.target === FlightPlanTemplateVersion)?.name).toBe(
      'flight_plan_template_versions',
    );
    expect(
      metadata.tables.find((item) => item.target === FlightPlanTemplateVersionWaypoint)?.name,
    ).toBe('flight_plan_template_version_waypoints');
    expect(
      metadata
        .filterIndices(FlightPlanTemplateVersionWaypoint)
        .find((item) => item.name === 'uq_flight_plan_template_version_waypoints_version_order'),
    ).toMatchObject({ columns: ['versionId', 'order'], unique: true });
    expect(
      metadata
        .filterColumns(FlightPlan)
        .find((item) => item.propertyName === 'sourceTemplateVersionId')?.options,
    ).toMatchObject({ nullable: true, type: 'bigint', unsigned: true });
  });

  it('adds materialized discovery fields and reversible public indexes', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanTemplateDiscovery1784555000000();

    await migration.up(queryRunner);

    const schema = queries.join('\n');
    expect(schema).toContain('ADD COLUMN `category`');
    expect(schema).toContain('ADD COLUMN `location_label`');
    expect(schema).toContain('ADD COLUMN `route_distance_meters`');
    expect(schema).toContain('ADD COLUMN `route_duration_seconds`');
    expect(schema).toContain('ADD COLUMN `centroid_latitude`');
    expect(schema).toContain('idx_flight_plan_templates_public_category_published_id');
    expect(schema).toContain('idx_flight_plan_template_versions_distance');

    await migration.down(queryRunner);
    const rollback = queries.join('\n');
    expect(rollback).toContain('DROP COLUMN `route_distance_meters`');
    expect(rollback).toContain('DROP COLUMN `location_label`');
    expect(rollback).toContain('idx_flight_plan_templates_public_status_updated_id');
  });

  it('backfills DRAFT version 1 and restores the Phase 1A route on rollback', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanTemplatePublishing1784554000000();
    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain("ENUM('DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED')");
    expect(schema).toContain('CREATE TABLE `flight_plan_template_versions`');
    expect(schema).toContain('CREATE TABLE `flight_plan_template_version_waypoints`');
    expect(schema).toContain('SELECT `id`, 1, `reserve_percent`, `created_at`');
    expect(schema).toContain('DROP TABLE `flight_plan_template_waypoints`');
    expect(schema).toContain('`source_template_version_id` BIGINT UNSIGNED NULL');

    await migration.down(queryRunner);
    const rollback = queries.join('\n');
    expect(rollback).toContain('CREATE TABLE `flight_plan_template_waypoints`');
    expect(rollback).toContain('DROP TABLE `flight_plan_template_version_waypoints`');
    expect(rollback).toContain('DROP TABLE `flight_plan_template_versions`');
  });
});
