import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { CreateFlightPlanTemplateCore1784553000000 } from '@api/database/migrations/1784553000000-CreateFlightPlanTemplateCore';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateWaypoint } from '@api/modules/flight-plan-templates/entities/flight-plan-template-waypoint.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

describe('flight plan template schema', () => {
  it('maps private templates, immutable waypoint snapshots and nullable provenance', () => {
    const metadata = getMetadataArgsStorage();
    expect(metadata.tables.find((item) => item.target === FlightPlanTemplate)?.name).toBe(
      'flight_plan_templates',
    );
    expect(metadata.tables.find((item) => item.target === FlightPlanTemplateWaypoint)?.name).toBe(
      'flight_plan_template_waypoints',
    );
    expect(
      metadata
        .filterIndices(FlightPlanTemplateWaypoint)
        .find((item) => item.name === 'uq_flight_plan_template_waypoints_template_order'),
    ).toMatchObject({ columns: ['templateId', 'order'], unique: true });
    expect(
      metadata.filterColumns(FlightPlan).find((item) => item.propertyName === 'sourceTemplateId')
        ?.options,
    ).toMatchObject({ nullable: true, type: 'bigint', unsigned: true });
  });

  it('uses a forward-only InnoDB migration with safe rollback order', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new CreateFlightPlanTemplateCore1784553000000();
    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain('CREATE TABLE `flight_plan_templates`');
    expect(schema).toContain('CREATE TABLE `flight_plan_template_waypoints`');
    expect(schema).toContain('POINT SRID 4326 NOT NULL');
    expect(schema).toContain('ON DELETE CASCADE ON UPDATE RESTRICT');
    expect(schema).toContain('`source_template_id` BIGINT UNSIGNED NULL');
    expect(schema).toContain('ON DELETE SET NULL ON UPDATE RESTRICT');
    expect(schema).toContain('ENGINE=InnoDB');

    await migration.down(queryRunner);
    expect(queries.slice(-3)).toEqual([
      expect.stringContaining('DROP FOREIGN KEY `fk_flight_plans_source_template_id`'),
      'DROP TABLE `flight_plan_template_waypoints`',
      'DROP TABLE `flight_plan_templates`',
    ]);
  });
});
