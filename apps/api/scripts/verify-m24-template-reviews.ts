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
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from '../src/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from '../src/modules/flight-plan-templates/entities/flight-plan-template-review.entity';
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
  const database = `skyroute_m24_${suffix}`;
  assert.match(database, /^skyroute_m24_\d+_\d+$/);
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
    const [creator, reviewer, secondReviewer] = await users.save(
      ['Creator', 'Reviewer', 'Second Reviewer'].map((displayName, index) =>
        users.create({
          archivedAt: null,
          deletedAt: null,
          displayName: `M24 ${displayName}`,
          email: `m24-${index}-${suffix}@example.test`,
          lastLoginAt: null,
          passwordHash: 'not-used-by-runtime-verifier',
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
        }),
      ),
    );
    assert.ok(creator && reviewer && secondReviewer);

    const drones = dataSource.getRepository(UserDrone);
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
        displayName: 'M24 review drone',
        droneModelId: null,
        isCustomConfiguration: true,
        ownerId: reviewer.id,
        status: UserDroneStatus.ACTIVE,
      }),
    );
    const batteries = dataSource.getRepository(Battery);
    const battery = await batteries.save(
      batteries.create({
        archivedAt: null,
        capacity: '5000.000',
        cycleCount: 1,
        healthPercent: '100.00',
        name: 'M24 review battery',
        status: BatteryStatus.ACTIVE,
        userDroneId: drone.id,
      }),
    );
    const secondDrone = await drones.save(
      drones.create({
        archivedAt: null,
        customSpecs: drone.customSpecs,
        displayName: 'M24 second review drone',
        droneModelId: null,
        isCustomConfiguration: true,
        ownerId: secondReviewer.id,
        status: UserDroneStatus.ACTIVE,
      }),
    );
    const secondBattery = await batteries.save(
      batteries.create({
        archivedAt: null,
        capacity: '5000.000',
        cycleCount: 1,
        healthPercent: '100.00',
        name: 'M24 second review battery',
        status: BatteryStatus.ACTIVE,
        userDroneId: secondDrone.id,
      }),
    );

    const templates = dataSource.getRepository(FlightPlanTemplate);
    const template = await templates.save(
      templates.create({
        archivedAt: null,
        category: FlightPlanTemplateCategory.SCENIC,
        coverMediaId: null,
        currentVersionId: null,
        deletedAt: null,
        description: 'M24 isolated review fixture',
        locality: null,
        locationLabel: null,
        name: 'M24 review template',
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

    const principal = (userId: string) => ({
      role: UserRole.USER,
      sessionId: `m24-${userId}`,
      userId,
    });
    const reviewService = new FlightPlanTemplateReviewService(dataSource);
    const ratingService = new FlightPlanTemplateRatingService(dataSource, reviewService);
    await assert.rejects(() =>
      ratingService.put(principal(reviewer.id), template.id, {
        reviewBody: 'Review without a persisted template-derived plan',
        score: 5,
      }),
    );
    await assert.rejects(() =>
      ratingService.put(principal(creator.id), template.id, {
        reviewBody: 'Owner review',
        score: 5,
      }),
    );

    const plans = dataSource.getRepository(FlightPlan);
    const createPlan = (
      ownerId: string,
      droneId: string,
      batteryId: string,
      versionId: string,
      name: string,
    ) =>
      plans.save(
        plans.create({
          archivedAt: null,
          batteryId,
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
          userDroneId: droneId,
        }),
      );
    const planOne = await createPlan(
      reviewer.id,
      drone.id,
      battery.id,
      versionOne.id,
      'M24 reviewer V1',
    );

    await Promise.all([
      ratingService.put(principal(reviewer.id), template.id, {
        reviewBody: 'Lộ trình rõ ràng.',
        score: 5,
        templateVersionId: versionOne.id,
      }),
      ratingService.put(principal(reviewer.id), template.id, {
        reviewBody: 'Lộ trình rõ ràng và dễ dùng.',
        score: 4,
        templateVersionId: versionOne.id,
      }),
    ]);
    const ratings = dataSource.getRepository(FlightPlanTemplateRating);
    const reviews = dataSource.getRepository(FlightPlanTemplateReview);
    assert.equal(await ratings.countBy({ templateId: template.id, userId: reviewer.id }), 1);
    assert.equal(await reviews.count(), 1);
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 4,
      ratingCount: 1,
      reviewCount: 1,
    });

    const beforeConfirmed = await reviewService.list(template.id, {
      page: 1,
      pageSize: 10,
      sort: 'NEWEST',
    });
    assert.equal(beforeConfirmed.items[0]?.hasConfirmedUsage, false);
    assert.equal(beforeConfirmed.items[0]?.version.versionNumber, 1);
    assert.equal(beforeConfirmed.items[0]?.reviewer.displayName, reviewer.displayName);
    assert.doesNotMatch(
      JSON.stringify(beforeConfirmed),
      /email|userId|ratingId|templateVersionId|flightPlanId|flightLogId|telemetry/i,
    );

    const logs = dataSource.getRepository(FlightLog);
    await logs.save(
      logs.create({
        analysisId: null,
        archivedAt: null,
        endedAt: null,
        flightPlanId: planOne.id,
        notes: null,
        originalFileReference: null,
        ownerId: reviewer.id,
        predictionSelectionSource: PredictionSelectionSource.NONE,
        predictionSnapshot: null,
        processingRevision: 1,
        qualityNotes: null,
        qualityReasonCode: 'FLIGHT_LOG_CONFIRMED',
        qualitySource: FlightLogQualitySource.USER,
        qualityStatus: FlightLogQualityStatus.CONFIRMED,
        qualityUpdatedAt: new Date(),
        schemaVersion: 'm24-v1',
        sourceType: FlightLogSourceType.MANUAL,
        startedAt: new Date(),
        title: 'M24 confirmed flight',
        validationSummary: {},
      }),
    );
    assert.equal(
      (await reviewService.list(template.id, { page: 1, pageSize: 10, sort: 'OLDEST' })).items[0]
        ?.hasConfirmedUsage,
      true,
    );

    const versionTwo = await createVersion(2);
    await createPlan(reviewer.id, drone.id, battery.id, versionTwo.id, 'M24 reviewer V2');
    const updated = await ratingService.put(principal(reviewer.id), template.id, {
      reviewBody: 'Nhận xét cho phiên bản mới.',
      score: 3,
      templateVersionId: versionTwo.id,
    });
    assert.equal(updated.myRating.versionNumber, 2);
    assert.equal(updated.myReview?.body, 'Nhận xét cho phiên bản mới.');
    const versionTwoList = await reviewService.list(template.id, {
      page: 1,
      pageSize: 10,
      sort: 'NEWEST',
    });
    assert.equal(versionTwoList.items[0]?.version.versionNumber, 2);
    assert.equal(versionTwoList.items[0]?.hasConfirmedUsage, false);

    await ratingService.put(principal(reviewer.id), template.id, {
      reviewBody: null,
      score: 3,
      templateVersionId: versionTwo.id,
    });
    assert.equal(await reviews.count(), 0);
    assert.equal(await ratings.countBy({ templateId: template.id }), 1);
    await ratingService.put(principal(reviewer.id), template.id, {
      reviewBody: 'Chỉ xóa phần chữ.',
      score: 3,
      templateVersionId: versionTwo.id,
    });
    await reviewService.remove(principal(reviewer.id), template.id);
    assert.equal(await reviews.count(), 0);
    assert.equal(await ratings.countBy({ templateId: template.id }), 1);
    await ratingService.put(principal(reviewer.id), template.id, {
      reviewBody: 'Sẽ bị cascade khi xóa điểm.',
      score: 3,
      templateVersionId: versionTwo.id,
    });
    await ratingService.remove(principal(reviewer.id), template.id);
    assert.equal(await ratings.countBy({ templateId: template.id }), 0);
    assert.equal(await reviews.count(), 0);

    await createPlan(
      secondReviewer.id,
      secondDrone.id,
      secondBattery.id,
      versionOne.id,
      'M24 second reviewer V1',
    );
    await ratingService.put(principal(secondReviewer.id), template.id, {
      score: 2,
      templateVersionId: versionOne.id,
    });
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 2,
      ratingCount: 1,
      reviewCount: 0,
    });
    await ratingService.put(principal(secondReviewer.id), template.id, {
      reviewBody: 'Nhận xét được thêm sau điểm sao.',
      score: 2,
      templateVersionId: versionOne.id,
    });
    await reviewService.remove(principal(reviewer.id), template.id);
    assert.equal(await reviews.count(), 1);
    assert.equal(
      (await reviewService.list(template.id, { page: 1, pageSize: 10, sort: 'NEWEST' })).items[0]
        ?.reviewer.displayName,
      secondReviewer.displayName,
    );

    template.status = FlightPlanTemplateStatus.HIDDEN;
    template.publishedAt = null;
    await templates.save(template);
    await assert.rejects(() =>
      reviewService.list(template.id, { page: 1, pageSize: 10, sort: 'NEWEST' }),
    );
    template.status = FlightPlanTemplateStatus.PUBLISHED;
    template.publishedAt = new Date();
    await templates.save(template);
    assert.equal(
      (await reviewService.list(template.id, { page: 1, pageSize: 10, sort: 'NEWEST' })).total,
      1,
    );
    await ratingService.remove(principal(secondReviewer.id), template.id);
    assert.equal(await ratings.countBy({ templateId: template.id }), 0);
    assert.equal(await reviews.count(), 0);

    const reviewIndexes = await dataSource.query<
      readonly Readonly<{ Column_name: string; Key_name: string; Non_unique: number }>[]
    >('SHOW INDEX FROM flight_plan_template_reviews');
    assert.ok(
      reviewIndexes.some(
        (row) =>
          row.Key_name === 'uq_template_reviews_rating' &&
          row.Column_name === 'rating_id' &&
          Number(row.Non_unique) === 0,
      ),
    );
    const reviewColumns = await dataSource.query<
      readonly Readonly<{ Field: string; Type: string }>[]
    >('SHOW COLUMNS FROM flight_plan_template_reviews');
    assert.match(
      reviewColumns.find((column) => column.Field === 'body')?.Type ?? '',
      /varchar\(1500\)/,
    );
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

run()
  .then(() => process.stdout.write('M24 Template review verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
