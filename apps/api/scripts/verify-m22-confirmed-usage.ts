import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import {
  AnalysisProgressStage,
  FlightAnalysisStatus,
} from '../src/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '../src/modules/analyses/entities/flight-analysis.entity';
import {
  AnalysisBatteryEstimate,
  BatteryEstimateStatus,
} from '../src/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { FlightLogQualityStatus } from '../src/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '../src/modules/flight-logs/entities/flight-log.entity';
import { FlightLogsService } from '../src/modules/flight-logs/flight-logs.service';
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplate } from '../src/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '../src/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import {
  loadConfirmedFlightCountsByVersion,
  loadTemplateMetrics,
} from '../src/modules/flight-plan-templates/template-library-metrics';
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
  const database = `skyroute_m22_${suffix}`;
  assert.match(database, /^skyroute_m22_\d+_\d+$/);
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
    const [creator, consumer] = await users.save([
      users.create({
        archivedAt: null,
        deletedAt: null,
        displayName: 'M22 Creator',
        email: `m22-creator-${suffix}@example.test`,
        lastLoginAt: null,
        passwordHash: 'not-used-by-runtime-verifier',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
      users.create({
        archivedAt: null,
        deletedAt: null,
        displayName: 'M22 Consumer',
        email: `m22-consumer-${suffix}@example.test`,
        lastLoginAt: null,
        passwordHash: 'not-used-by-runtime-verifier',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
    ]);
    const droneRepository = dataSource.getRepository(UserDrone);
    const drone = await droneRepository.save(
      droneRepository.create({
        archivedAt: null,
        customSpecs: {
          cruiseSpeedMps: 10,
          maxSpeedMps: 15,
          maxWindSpeedMps: 8,
          nominalFlightMinutes: 30,
          weightKg: 1.2,
        },
        displayName: 'M22 consumer drone',
        droneModelId: null,
        isCustomConfiguration: true,
        ownerId: consumer.id,
        status: UserDroneStatus.ACTIVE,
      }),
    );
    const batteryRepository = dataSource.getRepository(Battery);
    const battery = await batteryRepository.save(
      batteryRepository.create({
        archivedAt: null,
        capacity: '5000.000',
        cycleCount: 1,
        healthPercent: '100.00',
        name: 'M22 battery',
        status: BatteryStatus.ACTIVE,
        userDroneId: drone.id,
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
        description: 'M22 isolated confirmed-usage fixture',
        locality: null,
        locationLabel: null,
        name: 'M22 confirmed usage template',
        ownerId: creator.id,
        pendingVersionId: null,
        publishedAt: new Date(),
        region: null,
        sourceFlightPlanId: null,
        status: FlightPlanTemplateStatus.PUBLISHED,
      }),
    );
    const versions = dataSource.getRepository(FlightPlanTemplateVersion);
    const versionOne = await versions.save(
      versions.create({
        centroidLatitude: '10.7700000',
        centroidLongitude: '106.7000000',
        reservePercent: '20.00',
        routeBounds: { east: 106.71, north: 10.78, south: 10.76, west: 106.69 },
        routeDistanceMeters: '1000.000',
        routeDurationSeconds: '300.000',
        sourceFlightPlanId: null,
        templateId: template.id,
        versionNumber: 1,
        waypointCount: 2,
      }),
    );
    template.currentVersionId = versionOne.id;
    await templates.save(template);

    const plans = dataSource.getRepository(FlightPlan);
    let analysisSequence = 0;
    const createPlan = (name: string, versionId: string | null, templateId: string | null) =>
      plans.save(
        plans.create({
          archivedAt: null,
          batteryId: battery.id,
          name,
          ownerId: consumer.id,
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
          sourceTemplateId: templateId,
          sourceTemplateVersionId: versionId,
          status: FlightPlanStatus.DRAFT,
          userDroneId: drone.id,
        }),
      );
    const createAnalysis = async (plan: FlightPlan) => {
      analysisSequence += 1;
      const analyses = dataSource?.getRepository(FlightAnalysis);
      assert.ok(analyses);
      const now = new Date();
      const analysis = await analyses.save(
        analyses.create({
          attemptCount: 1,
          attemptNumber: 1,
          completedAt: now,
          executionCapabilities: null,
          failedAt: null,
          failedStage: null,
          failureCode: null,
          failureMessage: null,
          failureRetryable: null,
          flightPlanId: plan.id,
          idempotencyKey: `${plan.id}-${analysisSequence}`.padStart(64, '0'),
          inputHash: `${plan.id}`.padStart(64, '1'),
          inputSnapshot: {
            calculation: { kpis: { totalDistanceMeters: 1000, totalMissionSeconds: 300 } },
          } as FlightAnalysis['inputSnapshot'],
          jobContractVersion: 'm22-v1',
          jobId: null,
          lifecycleVersion: 1,
          progressPercent: 100,
          progressStage: AnalysisProgressStage.COMPLETED,
          queuedAt: now,
          retryOfAnalysisId: null,
          routeCalculationVersion: 'm22-v1',
          routeVersion: plan.routeVersion,
          ruleVersion: 'm22-rule-v1',
          safetyRuleResolvedAt: null,
          safetyRuleSetHash: null,
          safetyRuleSetId: null,
          startedAt: now,
          status: FlightAnalysisStatus.COMPLETED,
        }),
      );
      const estimates = dataSource?.getRepository(AnalysisBatteryEstimate);
      assert.ok(estimates);
      await estimates.save(
        estimates.create({
          assumptions: [],
          baseConsumptionFraction: '0.200000000',
          basisType: 'NOMINAL_FLIGHT_TIME',
          capacityBreachTimelineKey: null,
          confidenceComponents: {},
          confidenceLevel: 'HIGH',
          confidenceReasons: [],
          confidenceScore: 90,
          confidenceVersion: 'm22-v1',
          distributionStrategyVersion: 'm22-v1',
          expectedConsumptionFraction: '0.200000000',
          expectedFinalRemainingFraction: '0.800000000',
          expectedReserveMargin: '0.600000000',
          expectedReservePasses: true,
          factorBreakdown: {},
          factorConfigHash: '2'.repeat(64),
          factorConfigVersion: 'm22-v1',
          firstBreachTimelineKey: null,
          flightAnalysisId: analysis.id,
          formulaVersion: 'm22-v1',
          lowerConsumptionFraction: '0.180000000',
          lowerFinalRemainingFraction: '0.820000000',
          nominalCapacityMilliampHours: '5000.000000',
          nominalFlightTimeSeconds: '1800.000000',
          reasonCodes: [],
          reservePercent: '20.00',
          reservePolicyVersion: 'm22-v1',
          reserveThresholdFraction: '0.200000',
          status: BatteryEstimateStatus.AVAILABLE,
          totalMissionSeconds: '300.000000',
          upperConsumptionFraction: '0.220000000',
          upperFinalRemainingFraction: '0.780000000',
          upperReserveMargin: '0.580000000',
          upperReservePasses: true,
          usableCapacityMilliampHours: '5000.000000',
          usableFlightTimeSeconds: '1800.000000',
        }),
      );
      return analysis;
    };
    const logs = new FlightLogsService(dataSource);
    const principal = { role: UserRole.USER, sessionId: 'm22-consumer', userId: consumer.id };
    const createManualLog = async (plan: FlightPlan, title: string) => {
      const analysis = await createAnalysis(plan);
      const startedAt = new Date(Date.now() - 600_000);
      return logs.create(principal, {
        actualBatteryEndPercent: 75,
        actualBatteryStartPercent: 100,
        actualDistanceMeters: 1_020,
        analysisId: analysis.id,
        endedAt: new Date(startedAt.getTime() + 300_000).toISOString(),
        flightPlanId: plan.id,
        startedAt: startedAt.toISOString(),
        title,
      });
    };
    const metrics = () => loadTemplateMetrics(dataSource!.manager, template.id, creator.id);

    assert.deepEqual(await metrics(), {
      averageRating: null,
      confirmedFlightCount: 0,
      ratingCount: 0,
      saveCount: 0,
      savedByCurrentUser: false,
      useCount: 0,
      usedByCurrentUser: false,
    });
    const planOne = await createPlan('M22 plan V1 one', versionOne.id, template.id);
    assert.equal((await metrics()).useCount, 1);
    assert.equal((await metrics()).confirmedFlightCount, 0);
    const firstLog = await createManualLog(planOne, 'M22 incomplete log');
    assert.equal((await metrics()).confirmedFlightCount, 0);
    await logs.confirm(principal, firstLog.id);
    assert.equal((await metrics()).confirmedFlightCount, 1);
    const duplicateLog = await createManualLog(planOne, 'M22 duplicate log');
    await logs.confirm(principal, duplicateLog.id);
    assert.equal((await metrics()).confirmedFlightCount, 1);

    const planTwo = await createPlan('M22 plan V1 two', versionOne.id, template.id);
    const invalidLog = await createManualLog(planTwo, 'M22 invalid log');
    await logs.markInvalid(principal, invalidLog.id, { reasonCode: 'MANUAL_DATA_DISPUTED' });
    assert.equal((await metrics()).confirmedFlightCount, 1);
    const confirmedPlanTwoLog = await createManualLog(planTwo, 'M22 confirmed second plan');
    await logs.confirm(principal, confirmedPlanTwoLog.id);
    assert.equal((await metrics()).confirmedFlightCount, 2);

    const versionTwo = await versions.save(
      versions.create({
        centroidLatitude: '10.7800000',
        centroidLongitude: '106.7100000',
        reservePercent: '20.00',
        routeBounds: { east: 106.72, north: 10.79, south: 10.77, west: 106.7 },
        routeDistanceMeters: '1200.000',
        routeDurationSeconds: '360.000',
        sourceFlightPlanId: null,
        templateId: template.id,
        versionNumber: 2,
        waypointCount: 2,
      }),
    );
    const planThree = await createPlan('M22 plan V2', versionTwo.id, template.id);
    let versionCounts = await loadConfirmedFlightCountsByVersion(dataSource.manager, template.id, [
      versionOne.id,
      versionTwo.id,
    ]);
    assert.equal(versionCounts.get(versionOne.id), 2);
    assert.equal(versionCounts.get(versionTwo.id) ?? 0, 0);
    const versionTwoLog = await createManualLog(planThree, 'M22 confirmed V2 plan');
    await logs.confirm(principal, versionTwoLog.id);
    assert.equal((await metrics()).confirmedFlightCount, 3);
    versionCounts = await loadConfirmedFlightCountsByVersion(dataSource.manager, template.id, [
      versionOne.id,
      versionTwo.id,
    ]);
    assert.equal(versionCounts.get(versionOne.id), 2);
    assert.equal(versionCounts.get(versionTwo.id), 1);

    const nonTemplatePlan = await createPlan('M22 non-template plan', null, null);
    const nonTemplateLog = await createManualLog(nonTemplatePlan, 'M22 non-template log');
    await logs.confirm(principal, nonTemplateLog.id);
    assert.equal((await metrics()).confirmedFlightCount, 3);
    planOne.archivedAt = new Date();
    await plans.save(planOne);
    assert.equal((await metrics()).confirmedFlightCount, 3);
    await dataSource
      .getRepository(FlightLog)
      .createQueryBuilder()
      .update()
      .set({ archivedAt: new Date() })
      .where('flight_plan_id = :planId', { planId: planOne.id })
      .andWhere('quality_status = :status', { status: FlightLogQualityStatus.CONFIRMED })
      .execute();
    assert.equal((await metrics()).confirmedFlightCount, 2);

    const indexRows = await dataSource.query<
      readonly Readonly<{ Column_name: string; Key_name: string }>[]
    >(`SHOW INDEX FROM flight_logs WHERE Key_name = 'idx_flight_logs_plan_quality_archived'`);
    assert.deepEqual(
      indexRows.map((row) => row.Column_name),
      ['flight_plan_id', 'quality_status', 'archived_at'],
    );
    const explainRows = await dataSource.query<
      readonly Readonly<{ possible_keys: string | null; table: string }>[]
    >(
      `EXPLAIN SELECT COUNT(DISTINCT plan.id)
         FROM flight_plans plan
         INNER JOIN flight_logs log
           ON log.flight_plan_id = plan.id
          AND log.quality_status = 'CONFIRMED'
          AND log.archived_at IS NULL
        WHERE plan.source_template_id = ?
          AND plan.source_template_version_id IS NOT NULL`,
      [template.id],
    );
    const logPlan = explainRows.find((row) => row.table === 'log');
    assert.match(logPlan?.possible_keys ?? '', /idx_flight_logs_plan_quality_archived/);
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

run()
  .then(() => process.stdout.write('M22 confirmed Template usage verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
