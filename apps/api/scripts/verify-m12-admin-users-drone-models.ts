import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';
import { HttpException } from '@nestjs/common';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { environmentFilePaths, parseDatabaseEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { AdminManagementService } from '../src/modules/admin/admin-management.service';
import { bulkCreateDroneModelDraftsSchema } from '../src/modules/admin/admin-management.dto';
import { AuditLogService } from '../src/modules/audit/audit-log.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { AuditAction } from '../src/modules/audit/entities/audit-log.enums';
import { RefreshTokenSession } from '../src/modules/auth/entities/refresh-token-session.entity';
import { DroneModelsService } from '../src/modules/drone-catalog/drone-models.service';
import { DroneModel } from '../src/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '../src/modules/drone-catalog/entities/drone-model.enums';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import { UserDroneStatus } from '../src/modules/user-drones/entities/user-drone.enums';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

type CountRow = Readonly<{ count: string | number }>;
type AuditRow = Readonly<{ action: AuditAction; request_id: string | null }>;
type ModelSnapshot = Readonly<{
  cruiseSpeedMps: string;
  id: string;
  manufacturer: string;
  modelName: string;
  status: DroneModelStatus;
  updatedAt: string;
  version: number;
  weightKg: string;
}>;

function count(rows: unknown): number {
  assert.ok(Array.isArray(rows) && rows.length === 1);
  return Number((rows[0] as CountRow).count);
}

function principal(user: User) {
  return { role: user.role, sessionId: `verify-session-${user.id}`, userId: user.id } as const;
}

function hasErrorCode(error: unknown, code: string): boolean {
  if (!(error instanceof HttpException)) return false;
  const response = error.getResponse();
  return (
    typeof response === 'object' &&
    response !== null &&
    'code' in response &&
    response.code === code &&
    !JSON.stringify(response).includes('uq_drone_models')
  );
}

async function run(): Promise<void> {
  const environment = parseDatabaseEnvironment(process.env);
  const database = `skyroute_m12_management_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const adminConnection = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  let created = false;
  let dataSource: DataSource | undefined;
  try {
    await adminConnection.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    await dataSource.undoLastMigration();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);

    const userRepository = dataSource.getRepository(User);
    const users = await userRepository.save([
      userRepository.create({
        email: `admin-a-${randomUUID()}@example.test`,
        passwordHash: 'not-a-secret',
        displayName: 'Admin A',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
      userRepository.create({
        email: `admin-b-${randomUUID()}@example.test`,
        passwordHash: 'not-a-secret',
        displayName: 'Admin B',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
      userRepository.create({
        email: `pilot-${randomUUID()}@example.test`,
        passwordHash: 'not-a-secret',
        displayName: 'Pilot',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
    ]);
    const [adminA, adminB, pilot] = users;
    assert.ok(adminA && adminB && pilot);
    const sessionRepository = dataSource.getRepository(RefreshTokenSession);
    await sessionRepository.save(
      sessionRepository.create({
        userId: pilot.id,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 3_600_000),
        revokedAt: null,
        deviceMetadata: null,
      }),
    );

    const context = new CorrelationContextService();
    const audit = new AuditLogService(dataSource, context);
    const management = new AdminManagementService(dataSource, audit);
    const adminPrincipal = principal(adminA);
    const call = <T>(requestId: string, path: string, callback: () => Promise<T>) =>
      context.runRequest({ correlationId: requestId, method: 'POST', path }, callback);

    const listed = await management.listUsers({ page: 1, pageSize: 25, role: UserRole.USER });
    assert.equal(listed.total, 1);
    const locked = await call('m12-user-lock', `/admin/users/${pilot.id}/actions/lock`, () =>
      management.changeUserStatus(adminPrincipal, pilot.id, UserStatus.LOCKED, {
        reasonCode: 'SECURITY',
        note: 'Verifier lock',
        expectedUpdatedAt: pilot.updatedAt.toISOString(),
      }),
    );
    assert.equal(locked.status, UserStatus.LOCKED);
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM refresh_token_sessions WHERE user_id = ? AND revoked_at IS NOT NULL',
          [pilot.id],
        ),
      ),
      1,
    );
    const unlocked = await call('m12-user-unlock', `/admin/users/${pilot.id}/actions/unlock`, () =>
      management.changeUserStatus(adminPrincipal, pilot.id, UserStatus.ACTIVE, {
        reasonCode: 'OTHER',
        expectedUpdatedAt: String(locked.updatedAt),
      }),
    );
    assert.equal(unlocked.status, UserStatus.ACTIVE);
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM refresh_token_sessions WHERE user_id = ? AND revoked_at IS NULL',
          [pilot.id],
        ),
      ),
      0,
    );
    const archived = await call(
      'm12-user-archive',
      `/admin/users/${pilot.id}/actions/archive`,
      () =>
        management.changeUserStatus(adminPrincipal, pilot.id, UserStatus.ARCHIVED, {
          reasonCode: 'POLICY',
          expectedUpdatedAt: String(unlocked.updatedAt),
        }),
    );
    assert.equal(archived.status, UserStatus.ARCHIVED);

    const rollbackUser = await userRepository.save(
      userRepository.create({
        email: `rollback-${randomUUID()}@example.test`,
        passwordHash: 'not-a-secret',
        displayName: 'Rollback User',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
    );
    await sessionRepository.save(
      sessionRepository.create({
        userId: rollbackUser.id,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 3_600_000),
        revokedAt: null,
        deviceMetadata: null,
      }),
    );
    await dataSource.query(
      "CREATE TRIGGER m12_force_user_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'forced verifier failure'",
    );
    await assert.rejects(() =>
      management.changeUserStatus(adminPrincipal, rollbackUser.id, UserStatus.LOCKED, {
        reasonCode: 'SECURITY',
        expectedUpdatedAt: rollbackUser.updatedAt.toISOString(),
      }),
    );
    await dataSource.query('DROP TRIGGER m12_force_user_audit_failure');
    assert.equal(
      (await userRepository.findOneByOrFail({ id: rollbackUser.id })).status,
      UserStatus.ACTIVE,
    );
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM refresh_token_sessions WHERE user_id = ? AND revoked_at IS NULL',
          [rollbackUser.id],
        ),
      ),
      1,
    );

    const raceUser = await userRepository.save(
      userRepository.create({
        email: `race-${randomUUID()}@example.test`,
        passwordHash: 'not-a-secret',
        displayName: 'Race User',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
    );
    const userRace = await Promise.allSettled([
      call('m12-user-race-lock', `/admin/users/${raceUser.id}/actions/lock`, () =>
        management.changeUserStatus(adminPrincipal, raceUser.id, UserStatus.LOCKED, {
          reasonCode: 'SECURITY',
          expectedUpdatedAt: raceUser.updatedAt.toISOString(),
        }),
      ),
      call('m12-user-race-archive', `/admin/users/${raceUser.id}/actions/archive`, () =>
        management.changeUserStatus(adminPrincipal, raceUser.id, UserStatus.ARCHIVED, {
          reasonCode: 'POLICY',
          expectedUpdatedAt: raceUser.updatedAt.toISOString(),
        }),
      ),
    ]);
    assert.equal(userRace.filter((result) => result.status === 'fulfilled').length, 1);
    assert.ok(
      [UserStatus.LOCKED, UserStatus.ARCHIVED].includes(
        (await userRepository.findOneByOrFail({ id: raceUser.id })).status,
      ),
    );
    await assert.rejects(() =>
      management.changeUserStatus(adminPrincipal, adminA.id, UserStatus.LOCKED, {
        reasonCode: 'OTHER',
        expectedUpdatedAt: adminA.updatedAt.toISOString(),
      }),
    );
    await management.changeUserStatus(adminPrincipal, adminB.id, UserStatus.ARCHIVED, {
      reasonCode: 'OTHER',
      expectedUpdatedAt: adminB.updatedAt.toISOString(),
    });
    await assert.rejects(() =>
      management.changeUserStatus(principal(adminB), adminA.id, UserStatus.LOCKED, {
        reasonCode: 'OTHER',
        expectedUpdatedAt: adminA.updatedAt.toISOString(),
      }),
    );

    const input = {
      manufacturer: 'Verifier Air',
      modelName: 'Surveyor',
      version: 1,
      weightKg: 2.5,
      cruiseSpeedMps: 12,
      maxSpeedMps: 20,
      maxWindSpeedMps: 9,
      nominalFlightMinutes: 35,
    };
    const draft = (await call('m12-model-create', '/admin/drone-models', () =>
      management.createDroneModel(adminPrincipal, input),
    )) as ModelSnapshot;
    assert.equal(draft.status, DroneModelStatus.DRAFT);
    const updated = (await call('m12-model-update', `/admin/drone-models/${draft.id}`, () =>
      management.updateDroneModel(adminPrincipal, draft.id, {
        weightKg: 2.75,
        expectedUpdatedAt: String(draft.updatedAt),
      }),
    )) as ModelSnapshot;
    assert.equal(Number(updated.weightKg), 2.75);
    assert.equal(Number(updated.cruiseSpeedMps), 12);
    const published = (await call(
      'm12-model-publish',
      `/admin/drone-models/${draft.id}/actions/publish`,
      () =>
        management.publishDroneModel(adminPrincipal, draft.id, {
          expectedUpdatedAt: String(updated.updatedAt),
        }),
    )) as ModelSnapshot;
    const publicCatalog = new DroneModelsService(dataSource.getRepository(DroneModel));
    assert.equal(
      (await publicCatalog.listActive()).some((item) => item.id === draft.id),
      true,
    );

    const userDroneRepository = dataSource.getRepository(UserDrone);
    const reference = await userDroneRepository.save(
      userDroneRepository.create({
        ownerId: pilot.id,
        droneModelId: draft.id,
        displayName: 'Historical reference',
        isCustomConfiguration: false,
        customSpecs: null,
        status: UserDroneStatus.ACTIVE,
        archivedAt: null,
      }),
    );
    const version = (await call(
      'm12-model-version',
      `/admin/drone-models/${draft.id}/actions/create-version`,
      () =>
        management.createDroneModelVersion(adminPrincipal, draft.id, {
          version: 2,
          expectedUpdatedAt: String(published.updatedAt),
        }),
    )) as ModelSnapshot;
    assert.equal(version.status, DroneModelStatus.DRAFT);
    const archivedModel = (await call(
      'm12-model-archive',
      `/admin/drone-models/${draft.id}/actions/archive`,
      () =>
        management.archiveDroneModel(adminPrincipal, draft.id, {
          expectedUpdatedAt: String(published.updatedAt),
        }),
    )) as ModelSnapshot;
    assert.equal(archivedModel.status, DroneModelStatus.ARCHIVED);
    assert.equal(
      (await publicCatalog.listActive()).some((item) => item.id === draft.id),
      false,
    );
    assert.equal(
      (await userDroneRepository.findOneByOrFail({ id: reference.id })).droneModelId,
      draft.id,
    );

    const versionBeforeFailure = await dataSource
      .getRepository(DroneModel)
      .findOneByOrFail({ id: version.id });
    await dataSource.query(
      "CREATE TRIGGER m12_force_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'forced verifier failure'",
    );
    await assert.rejects(() =>
      call('m12-audit-failure', `/admin/drone-models/${version.id}`, () =>
        management.updateDroneModel(adminPrincipal, version.id, {
          weightKg: 3.5,
          expectedUpdatedAt: versionBeforeFailure.updatedAt.toISOString(),
        }),
      ),
    );
    await dataSource.query('DROP TRIGGER m12_force_audit_failure');
    assert.equal(
      (await dataSource.getRepository(DroneModel).findOneByOrFail({ id: version.id })).weightKg,
      versionBeforeFailure.weightKg,
    );

    const concurrent = await Promise.allSettled(
      [3, 3].map((nextVersion, index) =>
        call(
          `m12-concurrent-${index}`,
          `/admin/drone-models/${draft.id}/actions/create-version`,
          () =>
            management.createDroneModelVersion(adminPrincipal, draft.id, {
              version: nextVersion,
              expectedUpdatedAt: String(archivedModel.updatedAt),
            }),
        ),
      ),
    );
    assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM drone_models WHERE manufacturer = ? AND model_name = ? AND version = 3',
          [input.manufacturer, input.modelName],
        ),
      ),
      1,
    );

    const bulkItems = [1, 2, 3].map((number) => ({
      ...input,
      manufacturer: 'Bulk Verifier',
      modelName: `Surveyor ${number}`,
      version: 1,
    }));
    const bulk = await call('m12-model-bulk', '/admin/drone-models/bulk-drafts', () =>
      management.createDroneModelsBulk(
        adminPrincipal,
        bulkCreateDroneModelDraftsSchema.parse({ items: bulkItems }),
      ),
    );
    assert.equal(bulk.createdCount, 3);
    assert.deepEqual(
      bulk.items.map((item) => [item.manufacturer, item.modelName, item.version, item.status]),
      bulkItems.map((item) => [
        item.manufacturer,
        item.modelName,
        item.version,
        DroneModelStatus.DRAFT,
      ]),
    );
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM audit_logs WHERE request_id = ? AND action = ?',
          ['m12-model-bulk', AuditAction.DRONE_MODEL_DRAFT_CREATED],
        ),
      ),
      3,
    );

    const beforeForbiddenBulk = await dataSource.getRepository(DroneModel).count();
    await assert.rejects(
      () =>
        management.createDroneModelsBulk(
          principal(pilot),
          bulkCreateDroneModelDraftsSchema.parse({
            items: [
              { ...input, manufacturer: 'Forbidden Bulk Air', modelName: 'Denied', version: 1 },
            ],
          }),
        ),
      (error) => hasErrorCode(error, 'ADMIN_AUDIT_REQUIRED'),
    );
    assert.equal(await dataSource.getRepository(DroneModel).count(), beforeForbiddenBulk);

    const beforeInternalDuplicate = await dataSource.getRepository(DroneModel).count();
    await assert.rejects(
      () =>
        call('m12-model-bulk-duplicate', '/admin/drone-models/bulk-drafts', () =>
          management.createDroneModelsBulk(
            adminPrincipal,
            bulkCreateDroneModelDraftsSchema.parse({
              items: [
                { ...input, manufacturer: 'Duplicate Air', modelName: 'Scout', version: 1 },
                { ...input, manufacturer: ' duplicate air ', modelName: 'SCOUT', version: 1 },
              ],
            }),
          ),
        ),
      (error) => hasErrorCode(error, 'DRONE_MODEL_BULK_VALIDATION_FAILED'),
    );
    assert.equal(await dataSource.getRepository(DroneModel).count(), beforeInternalDuplicate);

    const beforeDatabaseConflict = await dataSource.getRepository(DroneModel).count();
    await assert.rejects(
      () =>
        call('m12-model-bulk-conflict', '/admin/drone-models/bulk-drafts', () =>
          management.createDroneModelsBulk(
            adminPrincipal,
            bulkCreateDroneModelDraftsSchema.parse({
              items: [{ ...input, modelName: 'New model that must roll back', version: 50 }, input],
            }),
          ),
        ),
      (error) => hasErrorCode(error, 'DRONE_MODEL_BULK_CONFLICT'),
    );
    assert.equal(await dataSource.getRepository(DroneModel).count(), beforeDatabaseConflict);

    const insertFailureItems = [
      { ...input, manufacturer: 'Insert Rollback Air', modelName: 'First insert', version: 1 },
      {
        ...input,
        manufacturer: 'Insert Rollback Air',
        modelName: 'Forced insert failure',
        version: 1,
      },
    ];
    const beforeInsertFailure = await dataSource.getRepository(DroneModel).count();
    await dataSource.query(`
      CREATE TRIGGER m12_force_second_bulk_insert_failure
      BEFORE INSERT ON drone_models FOR EACH ROW
      BEGIN
        IF NEW.model_name = 'Forced insert failure' THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'forced bulk insert failure';
        END IF;
      END
    `);
    await assert.rejects(() =>
      call('m12-model-bulk-insert-failure', '/admin/drone-models/bulk-drafts', () =>
        management.createDroneModelsBulk(
          adminPrincipal,
          bulkCreateDroneModelDraftsSchema.parse({ items: insertFailureItems }),
        ),
      ),
    );
    await dataSource.query('DROP TRIGGER m12_force_second_bulk_insert_failure');
    assert.equal(await dataSource.getRepository(DroneModel).count(), beforeInsertFailure);

    const auditRollbackItems = [1, 2].map((number) => ({
      ...input,
      manufacturer: 'Audit Rollback Air',
      modelName: `Rollback ${number}`,
      version: 1,
    }));
    const beforeAuditFailure = await dataSource.getRepository(DroneModel).count();
    await dataSource.query(
      "CREATE TRIGGER m12_force_bulk_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'forced bulk verifier failure'",
    );
    await assert.rejects(() =>
      call('m12-model-bulk-audit-failure', '/admin/drone-models/bulk-drafts', () =>
        management.createDroneModelsBulk(
          adminPrincipal,
          bulkCreateDroneModelDraftsSchema.parse({ items: auditRollbackItems }),
        ),
      ),
    );
    await dataSource.query('DROP TRIGGER m12_force_bulk_audit_failure');
    assert.equal(await dataSource.getRepository(DroneModel).count(), beforeAuditFailure);

    const concurrentBulkItems = [1, 2].map((number) => ({
      ...input,
      manufacturer: 'Concurrent Bulk Air',
      modelName: `Concurrent ${number}`,
      version: 1,
    }));
    const concurrentBulk = await Promise.allSettled(
      [0, 1].map((number) =>
        call(`m12-model-bulk-race-${number}`, '/admin/drone-models/bulk-drafts', () =>
          management.createDroneModelsBulk(
            adminPrincipal,
            bulkCreateDroneModelDraftsSchema.parse({ items: concurrentBulkItems }),
          ),
        ),
      ),
    );
    assert.equal(concurrentBulk.filter((result) => result.status === 'fulfilled').length, 1);
    const rejectedBulk = concurrentBulk.find((result) => result.status === 'rejected');
    assert.ok(
      rejectedBulk?.status === 'rejected' &&
        hasErrorCode(rejectedBulk.reason, 'DRONE_MODEL_BULK_CONFLICT'),
    );
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM drone_models WHERE manufacturer = ?',
          ['Concurrent Bulk Air'],
        ),
      ),
      2,
    );
    const auditRows = (await dataSource.query(
      'SELECT action, request_id FROM audit_logs WHERE request_id LIKE ?',
      ['m12-%'],
    )) as AuditRow[];
    assert.ok(
      auditRows.some(
        (row) => row.action === AuditAction.USER_LOCKED && row.request_id === 'm12-user-lock',
      ),
    );
    assert.ok(
      auditRows.some(
        (row) =>
          row.action === AuditAction.DRONE_MODEL_VERSION_PUBLISHED &&
          row.request_id === 'm12-model-publish',
      ),
    );
    assert.ok((await dataSource.getRepository(AuditLog).count()) >= auditRows.length);
    process.stdout.write('M12 admin users and drone models verification passed.\n');
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await adminConnection.query(`DROP DATABASE \`${database}\``);
    await adminConnection.end();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exitCode = 1;
});
