import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import {
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogSourceType,
  PredictionSelectionSource,
} from '../src/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '../src/modules/flight-logs/entities/flight-log.entity';
import type { FlightPlanTemplateResponse } from '../src/modules/flight-plan-templates/dto/flight-plan-template.response';
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from '../src/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplate } from '../src/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '../src/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplateRatingService } from '../src/modules/flight-plan-templates/flight-plan-template-rating.service';
import { FlightPlanTemplateReviewService } from '../src/modules/flight-plan-templates/flight-plan-template-review.service';
import { loadTemplateRatingSummary } from '../src/modules/flight-plan-templates/template-library-metrics';
import { FlightPlanStatus } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlan } from '../src/modules/flight-plans/entities/flight-plan.entity';
import { Battery } from '../src/modules/user-drones/entities/battery.entity';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import {
  BatteryStatus,
  UserDroneStatus,
} from '../src/modules/user-drones/entities/user-drone.enums';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

async function run(): Promise<void> {
  const suffix = `${process.pid}_${Date.now()}`;
  const database = `skyroute_m23_${suffix}`;
  assert.match(database, /^skyroute_m23_\d+_\d+$/);
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let dataSource: DataSource | undefined;
  let created = false;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);

    const users = dataSource.getRepository(User);
    const [creator, consumerA, consumerB] = await users.save(
      ['Creator', 'Consumer A', 'Consumer B'].map((displayName, index) =>
        users.create({
          archivedAt: null,
          deletedAt: null,
          displayName: `M23 ${displayName}`,
          email: `m23-${index}-${suffix}@example.test`,
          lastLoginAt: null,
          passwordHash: 'not-used-by-runtime-verifier',
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
        }),
      ),
    );
    assert.ok(creator && consumerA && consumerB);

    const drones = dataSource.getRepository(UserDrone);
    const batteries = dataSource.getRepository(Battery);
    const deviceByOwner = new Map<string, Readonly<{ batteryId: string; droneId: string }>>();
    for (const owner of [consumerA, consumerB]) {
      const drone = await drones.save(
        drones.create({
          archivedAt: null,
          customSpecs: {
            cruiseSpeedMps: 10,
            maxSpeedMps: 15,
            maxWindSpeedMps: 8,
            nominalFlightMinutes: 30,
            weightKg: 1.2,
          },
          displayName: `M23 drone ${owner.id}`,
          droneModelId: null,
          isCustomConfiguration: true,
          ownerId: owner.id,
          status: UserDroneStatus.ACTIVE,
        }),
      );
      const battery = await batteries.save(
        batteries.create({
          archivedAt: null,
          capacity: '5000.000',
          cycleCount: 1,
          healthPercent: '100.00',
          name: `M23 battery ${owner.id}`,
          status: BatteryStatus.ACTIVE,
          userDroneId: drone.id,
        }),
      );
      deviceByOwner.set(owner.id, { batteryId: battery.id, droneId: drone.id });
    }

    const templates = dataSource.getRepository(FlightPlanTemplate);
    const template = await templates.save(
      templates.create({
        archivedAt: null,
        category: FlightPlanTemplateCategory.SCENIC,
        coverMediaId: null,
        currentVersionId: null,
        deletedAt: null,
        description: 'M23 isolated rating fixture',
        locality: null,
        locationLabel: null,
        name: 'M23 rating template',
        ownerId: creator.id,
        pendingVersionId: null,
        publishedAt: new Date(),
        region: null,
        sourceFlightPlanId: null,
        status: FlightPlanTemplateStatus.PUBLISHED,
      }),
    );
    const versions = dataSource.getRepository(FlightPlanTemplateVersion);
    const createVersion = (versionNumber: number) =>
      versions.save(
        versions.create({
          centroidLatitude: '10.7700000',
          centroidLongitude: '106.7000000',
          reservePercent: '20.00',
          routeBounds: { east: 106.71, north: 10.78, south: 10.76, west: 106.69 },
          routeDistanceMeters: `${1000 + versionNumber * 100}.000`,
          routeDurationSeconds: '300.000',
          sourceFlightPlanId: null,
          templateId: template.id,
          versionNumber,
          waypointCount: 2,
        }),
      );
    const versionOne = await createVersion(1);
    template.currentVersionId = versionOne.id;
    await templates.save(template);

    const plans = dataSource.getRepository(FlightPlan);
    const createPlan = async (ownerId: string, versionId: string, name: string) => {
      const device = deviceByOwner.get(ownerId);
      assert.ok(device);
      return plans.save(
        plans.create({
          archivedAt: null,
          batteryId: device.batteryId,
          name,
          ownerId,
          readyAnalysisId: null,
          readyAt: null,
          readyInputHash: null,
          readyRouteVersion: null,
          readyRuleSetVersion: null,
          readySafetyEvaluationId: null,
          readySafetyStatus: null,
          reservePercent: '20.00',
          routeGeometry: null,
          routeVersion: 1,
          scheduledAt: new Date(Date.now() + 86_400_000),
          sourceTemplateId: template.id,
          sourceTemplateVersionId: versionId,
          status: FlightPlanStatus.DRAFT,
          userDroneId: device.droneId,
        }),
      );
    };
    const ratingService = new FlightPlanTemplateRatingService(
      dataSource,
      new FlightPlanTemplateReviewService(dataSource),
    );
    const principal = (userId: string) => ({
      role: UserRole.USER,
      sessionId: `m23-${userId}`,
      userId,
    });

    await assert.rejects(() =>
      ratingService.put(principal(consumerA.id), template.id, { score: 5 }),
    );
    await assert.rejects(() => ratingService.put(principal(creator.id), template.id, { score: 5 }));
    const planA = await createPlan(consumerA.id, versionOne.id, 'M23 consumer A V1');
    await assert.rejects(() =>
      ratingService.put(principal(consumerA.id), template.id, {
        score: 5,
        templateVersionId: '999999999',
      }),
    );

    await Promise.all([
      ratingService.put(principal(consumerA.id), template.id, { score: 5 }),
      ratingService.put(principal(consumerA.id), template.id, { score: 5 }),
    ]);
    const ratings = dataSource.getRepository(FlightPlanTemplateRating);
    assert.equal(await ratings.countBy({ templateId: template.id, userId: consumerA.id }), 1);
    await ratingService.put(principal(consumerA.id), template.id, { score: 4 });
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 4,
      ratingCount: 1,
      reviewCount: 0,
    });

    await createPlan(consumerB.id, versionOne.id, 'M23 consumer B V1');
    await ratingService.put(principal(consumerB.id), template.id, { score: 2 });
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 3,
      ratingCount: 2,
      reviewCount: 0,
    });

    const logs = dataSource.getRepository(FlightLog);
    await logs.save(
      logs.create({
        analysisId: null,
        archivedAt: null,
        endedAt: null,
        flightPlanId: planA.id,
        notes: null,
        originalFileReference: null,
        ownerId: consumerA.id,
        predictionSelectionSource: PredictionSelectionSource.NONE,
        predictionSnapshot: null,
        processingRevision: 1,
        qualityNotes: null,
        qualityReasonCode: 'FLIGHT_LOG_CONFIRMED',
        qualitySource: FlightLogQualitySource.USER,
        qualityStatus: FlightLogQualityStatus.CONFIRMED,
        qualityUpdatedAt: new Date(),
        schemaVersion: 'm23-v1',
        sourceType: FlightLogSourceType.MANUAL,
        startedAt: new Date(),
        title: 'M23 confirmed flight',
        validationSummary: {},
      }),
    );
    const fakeResponse = {
      id: template.id,
      isOwner: false,
      status: FlightPlanTemplateStatus.PUBLISHED,
    } as FlightPlanTemplateResponse;
    const detail = await ratingService.enrichDetail(principal(consumerA.id), fakeResponse);
    assert.equal(detail.ratingEligibility.hasConfirmedFlight, true);
    assert.equal(detail.myRating?.score, 4);
    const privateJson = JSON.stringify(detail);
    assert.doesNotMatch(privateJson, /userId|ownerId|flightPlanId|rater|email/i);
    assert.equal(privateJson.includes(consumerA.email), false);

    const versionTwo = await createVersion(2);
    template.currentVersionId = versionTwo.id;
    await templates.save(template);
    await createPlan(consumerA.id, versionTwo.id, 'M23 consumer A V2');
    await ratingService.put(principal(consumerA.id), template.id, { score: 3 });
    const ratingA = await ratings.findOneByOrFail({
      templateId: template.id,
      userId: consumerA.id,
    });
    assert.equal(ratingA.templateVersionId, versionTwo.id);
    assert.equal(await ratings.countBy({ templateId: template.id }), 2);

    template.status = FlightPlanTemplateStatus.HIDDEN;
    template.publishedAt = null;
    await templates.save(template);
    await assert.rejects(() =>
      ratingService.put(principal(consumerA.id), template.id, { score: 5 }),
    );
    assert.equal(await ratings.countBy({ templateId: template.id }), 2);
    await ratingService.remove(principal(consumerB.id), template.id);
    assert.equal(await ratings.countBy({ templateId: template.id }), 1);
    template.status = FlightPlanTemplateStatus.PUBLISHED;
    template.publishedAt = new Date();
    await templates.save(template);
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 3,
      ratingCount: 1,
      reviewCount: 0,
    });

    const indexRows = await dataSource.query<
      readonly Readonly<{ Column_name: string; Key_name: string }>[]
    >(`SHOW INDEX FROM flight_plan_template_ratings`);
    assert.ok(indexRows.some((row) => row.Key_name === 'uq_template_ratings_user_template'));
    assert.ok(indexRows.some((row) => row.Key_name === 'idx_template_ratings_template_score'));
    const explainRows = await dataSource.query<readonly Readonly<{ key: string | null }>[]>(
      `EXPLAIN SELECT AVG(score), COUNT(*) FROM flight_plan_template_ratings WHERE template_id = ?`,
      [template.id],
    );
    assert.match(explainRows[0]?.key ?? '', /idx_template_ratings_template_score/);
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

run()
  .then(() => process.stdout.write('M23 Template rating verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
