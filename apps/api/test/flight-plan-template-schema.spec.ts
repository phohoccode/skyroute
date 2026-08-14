import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { AddFlightPlanTemplatePublishing1784554000000 } from '@api/database/migrations/1784554000000-AddFlightPlanTemplatePublishing';
import { AddFlightPlanTemplateDiscovery1784555000000 } from '@api/database/migrations/1784555000000-AddFlightPlanTemplateDiscovery';
import { AddFlightPlanTemplatePersonalLibrary1784556000000 } from '@api/database/migrations/1784556000000-AddFlightPlanTemplatePersonalLibrary';
import { AddFlightPlanTemplateWaypointPoi1784557000000 } from '@api/database/migrations/1784557000000-AddFlightPlanTemplateWaypointPoi';
import { AddFlightPlanTemplateMedia1784558000000 } from '@api/database/migrations/1784558000000-AddFlightPlanTemplateMedia';
import { AddConfirmedTemplateUsageIndex1784559000000 } from '@api/database/migrations/1784559000000-AddConfirmedTemplateUsageIndex';
import { CreateFlightPlanTemplateRatings1784560000000 } from '@api/database/migrations/1784560000000-CreateFlightPlanTemplateRatings';
import { CreateFlightPlanTemplateReviews1784561000000 } from '@api/database/migrations/1784561000000-CreateFlightPlanTemplateReviews';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { FlightPlanTemplateMedia } from '@api/modules/flight-plan-templates/entities/flight-plan-template-media.entity';
import { FlightPlanTemplateRating } from '@api/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from '@api/modules/flight-plan-templates/entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplateVersionWaypoint } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version-waypoint.entity';
import { SavedFlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/saved-flight-plan-template.entity';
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

  it('adds the personal library, pending version provenance and reversible indexes', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanTemplatePersonalLibrary1784556000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain('CREATE TABLE `saved_flight_plan_templates`');
    expect(schema).toContain('uq_saved_flight_plan_templates_user_template');
    expect(schema).toContain('ADD COLUMN `pending_version_id` BIGINT UNSIGNED NULL');
    expect(schema).toContain('fk_flight_plan_templates_pending_version');
    expect(schema).toContain('ADD COLUMN `source_flight_plan_id` BIGINT UNSIGNED NULL');
    expect(schema).toContain('idx_flight_plans_owner_source_template_created_id');

    await migration.down(queryRunner);
    const rollback = queries.join('\n');
    expect(rollback).toContain('DROP COLUMN `pending_version_id`');
    expect(rollback).toContain('DROP COLUMN `source_flight_plan_id`');
    expect(rollback).toContain('DROP TABLE `saved_flight_plan_templates`');
    expect(
      getMetadataArgsStorage().tables.find((item) => item.target === SavedFlightPlanTemplate)?.name,
    ).toBe('saved_flight_plan_templates');
  });

  it('adds nullable waypoint POI metadata without fake backfill and removes it safely', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanTemplateWaypointPoi1784557000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain("ADD COLUMN `poi_type` ENUM('VIDEO', 'PHOTO', 'SCENIC') NULL");
    expect(schema).toContain('ADD COLUMN `poi_title` VARCHAR(160) NULL');
    expect(schema).toContain('ADD COLUMN `poi_description` VARCHAR(1000) NULL');
    expect(schema).toContain('chk_template_version_waypoints_poi_complete');
    expect(schema).not.toContain('UPDATE `flight_plan_template_version_waypoints`');

    await migration.down(queryRunner);
    const rollback = queries.join('\n');
    expect(rollback).toContain('DROP CHECK `chk_template_version_waypoints_poi_complete`');
    expect(rollback).toContain('DROP COLUMN `poi_type`');
  });

  it('adds optional template media and a same-template cover constraint', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddFlightPlanTemplateMedia1784558000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain('CREATE TABLE `flight_plan_template_media`');
    expect(schema).toContain('`cover_media_id` BIGINT UNSIGNED NULL');
    expect(schema).toContain('FOREIGN KEY (`cover_media_id`, `id`)');
    expect(schema).toContain('REFERENCES `flight_plan_template_media` (`id`, `template_id`)');
    expect(schema).not.toContain('UPDATE `flight_plan_templates`');
    expect(
      getMetadataArgsStorage().tables.find((item) => item.target === FlightPlanTemplateMedia)?.name,
    ).toBe('flight_plan_template_media');

    await migration.down(queryRunner);
    const rollback = queries.join('\n');
    expect(rollback).toContain('DROP FOREIGN KEY `fk_flight_plan_templates_cover_media`');
    expect(rollback).toContain('DROP TABLE `flight_plan_template_media`');
  });

  it('adds a constrained one-rating-per-user/template table with exact version provenance', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new CreateFlightPlanTemplateRatings1784560000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain('CREATE TABLE `flight_plan_template_ratings`');
    expect(schema).toContain('UNIQUE KEY `uq_template_ratings_user_template`');
    expect(schema).toContain('CHECK (`score` BETWEEN 1 AND 5)');
    expect(schema).toContain('FOREIGN KEY (`template_version_id`, `template_id`)');
    expect(schema).toContain('ON DELETE RESTRICT');
    expect(schema).toContain('DATETIME(3)');
    expect(schema).not.toMatch(/review|comment|materialized/i);
    expect(
      getMetadataArgsStorage().tables.find((item) => item.target === FlightPlanTemplateRating)
        ?.name,
    ).toBe('flight_plan_template_ratings');

    await migration.down(queryRunner);
    expect(queries.at(-1)).toBe('DROP TABLE `flight_plan_template_ratings`');
  });

  it('adds one optional plain-text review per rating with cascade cleanup', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new CreateFlightPlanTemplateReviews1784561000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');
    expect(schema).toContain('CREATE TABLE `flight_plan_template_reviews`');
    expect(schema).toContain('UNIQUE KEY `uq_template_reviews_rating` (`rating_id`)');
    expect(schema).toContain('`body` VARCHAR(1500) NOT NULL');
    expect(schema).toContain('FOREIGN KEY (`rating_id`)');
    expect(schema).toContain('ON DELETE CASCADE ON UPDATE RESTRICT');
    expect(schema).toContain('CHECK (CHAR_LENGTH(TRIM(`body`)) BETWEEN 1 AND 1500)');
    expect(schema).not.toMatch(/user_id|template_version_id|score|moderation|helpful/i);
    expect(
      getMetadataArgsStorage().tables.find((item) => item.target === FlightPlanTemplateReview)
        ?.name,
    ).toBe('flight_plan_template_reviews');

    await migration.down(queryRunner);
    expect(queries.at(-1)).toBe('DROP TABLE `flight_plan_template_reviews`');
  });

  it('adds a reversible covering index for canonical confirmed-log existence checks', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new AddConfirmedTemplateUsageIndex1784559000000();

    await migration.up(queryRunner);
    expect(queries.join('\n')).toContain(
      '`idx_flight_logs_plan_quality_archived`\n          (`flight_plan_id`, `quality_status`, `archived_at`)',
    );
    expect(
      getMetadataArgsStorage()
        .filterIndices(FlightLog)
        .find((item) => item.name === 'idx_flight_logs_plan_quality_archived'),
    ).toMatchObject({ columns: ['flightPlanId', 'qualityStatus', 'archivedAt'] });

    await migration.down(queryRunner);
    expect(queries.join('\n')).toContain('DROP INDEX `idx_flight_logs_plan_quality_archived`');
  });
});
