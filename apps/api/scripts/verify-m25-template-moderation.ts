import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { AuditLogService } from '../src/modules/audit/audit-log.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateReportReason,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from '../src/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReport } from '../src/modules/flight-plan-templates/entities/flight-plan-template-report.entity';
import { FlightPlanTemplateReview } from '../src/modules/flight-plan-templates/entities/flight-plan-template-review.entity';
import { FlightPlanTemplateVersion } from '../src/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplate } from '../src/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateModerationService } from '../src/modules/flight-plan-templates/flight-plan-template-moderation.service';
import { FlightPlanTemplateReportService } from '../src/modules/flight-plan-templates/flight-plan-template-report.service';
import { loadTemplateRatingSummary } from '../src/modules/flight-plan-templates/template-library-metrics';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

const principal = (userId: string, role: UserRole) => ({
  role,
  sessionId: `m25-session-${userId}`,
  userId,
});

async function run(): Promise<void> {
  const suffix = `${process.pid}_${Date.now()}`;
  const database = `skyroute_m25_${suffix}`;
  assert.match(database, /^skyroute_m25_\d+_\d+$/);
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
    const [creator, reviewer, reporter, admin] = await users.save(
      [
        ['Creator', UserRole.USER],
        ['Reviewer', UserRole.USER],
        ['Reporter', UserRole.USER],
        ['Admin', UserRole.ADMIN],
      ].map(([displayName, role], index) =>
        users.create({
          archivedAt: null,
          deletedAt: null,
          displayName: `M25 ${displayName}`,
          email: `m25-${index}-${suffix}@example.test`,
          lastLoginAt: null,
          passwordHash: 'not-used-by-runtime-verifier',
          role: role as UserRole,
          status: UserStatus.ACTIVE,
        }),
      ),
    );
    assert.ok(creator && reviewer && reporter && admin);

    const templates = dataSource.getRepository(FlightPlanTemplate);
    const template = await templates.save(
      templates.create({
        archivedAt: null,
        category: FlightPlanTemplateCategory.SCENIC,
        coverMediaId: null,
        currentVersionId: null,
        deletedAt: null,
        description: 'M25 report and moderation fixture',
        locality: null,
        locationLabel: 'M25 location',
        moderatedAt: null,
        moderatedByUserId: null,
        moderationReason: null,
        moderationRevision: 0,
        name: 'M25 public template',
        ownerId: creator.id,
        pendingVersionId: null,
        publishedAt: new Date(),
        region: null,
        sourceFlightPlanId: null,
        status: FlightPlanTemplateStatus.PUBLISHED,
      }),
    );
    const versions = dataSource.getRepository(FlightPlanTemplateVersion);
    const version = await versions.save(
      versions.create({
        centroidLatitude: '10.0000000',
        centroidLongitude: '106.0000000',
        reservePercent: '20.00',
        routeBounds: { east: 106.01, north: 10.01, south: 10, west: 106 },
        routeDistanceMeters: '1000.000',
        routeDurationSeconds: '100.000',
        sourceFlightPlanId: null,
        templateId: template.id,
        versionNumber: 1,
        waypointCount: 2,
      }),
    );
    template.currentVersionId = version.id;
    await templates.save(template);

    const ratings = dataSource.getRepository(FlightPlanTemplateRating);
    const rating = await ratings.save(
      ratings.create({
        score: 4,
        templateId: template.id,
        templateVersionId: version.id,
        userId: reviewer.id,
      }),
    );
    const reviews = dataSource.getRepository(FlightPlanTemplateReview);
    const review = await reviews.save(
      reviews.create({ body: 'M25 visible review', ratingId: rating.id }),
    );
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 4,
      ratingCount: 1,
      reviewCount: 1,
    });

    const reportService = new FlightPlanTemplateReportService(dataSource);
    const templateReport = await reportService.reportTemplate(
      principal(reporter.id, UserRole.USER),
      template.id,
      { reason: FlightPlanTemplateReportReason.PRIVACY },
    );
    await assert.rejects(() =>
      reportService.reportTemplate(principal(reporter.id, UserRole.USER), template.id, {
        reason: FlightPlanTemplateReportReason.SPAM,
      }),
    );
    await assert.rejects(() =>
      reportService.reportTemplate(principal(creator.id, UserRole.USER), template.id, {
        reason: FlightPlanTemplateReportReason.SPAM,
      }),
    );

    const auditLogs = new AuditLogService(dataSource, {
      getCorrelationId: () => 'm25-runtime-verifier',
      getRequestDetails: () => ({ method: 'POST', path: '/verify/m25' }),
    } as never);
    const moderation = new FlightPlanTemplateModerationService(dataSource, auditLogs);
    const currentTemplate = await templates.findOneByOrFail({ id: template.id });
    await moderation.hideTemplate(principal(admin.id, UserRole.ADMIN), template.id, {
      expectedUpdatedAt: currentTemplate.updatedAt.toISOString(),
      reason: 'Verified policy violation',
    });
    assert.equal(
      (await templates.findOneByOrFail({ id: template.id })).status,
      FlightPlanTemplateStatus.HIDDEN,
    );
    assert.equal(
      (
        await dataSource
          .getRepository(FlightPlanTemplateReport)
          .findOneByOrFail({ id: templateReport.id })
      ).status,
      FlightPlanTemplateReportStatus.RESOLVED,
    );
    assert.equal(await dataSource.getRepository(AuditLog).count(), 1);
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 4,
      ratingCount: 1,
      reviewCount: 1,
    });

    const hiddenTemplate = await templates.findOneByOrFail({ id: template.id });
    await moderation.restoreTemplate(principal(admin.id, UserRole.ADMIN), template.id, {
      expectedUpdatedAt: hiddenTemplate.updatedAt.toISOString(),
      reason: 'Remediation confirmed',
    });
    const secondReport = await reportService.reportTemplate(
      principal(reporter.id, UserRole.USER),
      template.id,
      { reason: FlightPlanTemplateReportReason.SPAM },
    );
    assert.notEqual(secondReport.id, templateReport.id);

    await reportService.reportReview(principal(creator.id, UserRole.USER), template.id, review.id, {
      reason: FlightPlanTemplateReportReason.OFF_TOPIC,
    });
    const currentReview = await reviews.findOneByOrFail({ id: review.id });
    await moderation.hideReview(principal(admin.id, UserRole.ADMIN), review.id, {
      expectedUpdatedAt: currentReview.updatedAt.toISOString(),
      reason: 'Review requires remediation',
    });
    assert.equal(
      (await reviews.findOneByOrFail({ id: review.id })).moderationStatus,
      FlightPlanTemplateReviewModerationStatus.HIDDEN,
    );
    assert.deepEqual(await loadTemplateRatingSummary(dataSource.manager, template.id), {
      averageRating: 4,
      ratingCount: 1,
      reviewCount: 0,
    });
    const hiddenReview = await reviews.findOneByOrFail({ id: review.id });
    await moderation.restoreReview(principal(admin.id, UserRole.ADMIN), review.id, {
      expectedUpdatedAt: hiddenReview.updatedAt.toISOString(),
      reason: 'Review remediated',
    });
    assert.equal((await loadTemplateRatingSummary(dataSource.manager, template.id)).reviewCount, 1);
    assert.equal(await ratings.countBy({ templateId: template.id }), 1);

    const reportColumns = await dataSource.query<
      readonly Readonly<{ Field: string; Extra: string }>[]
    >('SHOW COLUMNS FROM flight_plan_template_reports');
    assert.match(
      reportColumns.find((column) => column.Field === 'open_reporter_user_id')?.Extra ?? '',
      /STORED GENERATED/i,
    );
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

run()
  .then(() => process.stdout.write('M25 Template moderation verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
