import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { CurrentPrincipal } from '../src/common/auth/current-principal.decorator';
import type { AuthenticatedPrincipal } from '../src/common/auth/authenticated-principal';
import { AccessTokenAuthGuard } from '../src/common/auth/access-token-auth.guard';
import { Roles } from '../src/common/auth/roles.decorator';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { CorrelationIdMiddleware } from '../src/common/http/correlation-id.middleware';
import { ObservabilityModule } from '../src/common/observability.module';
import { environmentFilePaths, parseDatabaseEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { AuditLogService } from '../src/modules/audit/audit-log.service';
import { AuditAction, AuditEntityType } from '../src/modules/audit/entities/audit-log.enums';
import { InvalidAccessTokenException } from '../src/modules/auth/auth.exceptions';
import { RefreshSessionService } from '../src/modules/auth/services/refresh-session.service';
import { TokenService } from '../src/modules/auth/services/token.service';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

type Address = Readonly<{ port: number }>;
type CountRow = Readonly<{ count: string | number }>;
type IndexRow = Readonly<{ Key_name: string }>;
type AuditRow = Readonly<{
  action: string;
  actor_user_id: string;
  after_snapshot: unknown;
  before_snapshot: unknown;
  id: string;
}>;

function rows<T>(value: unknown): readonly T[] {
  if (!Array.isArray(value)) throw new Error('Expected SQL rows');
  return value as readonly T[];
}

function count(value: unknown): number {
  if (!Array.isArray(value) || value.length !== 1) throw new Error('Expected a count row');
  return Number((value[0] as CountRow).count);
}

@Controller('_verify/m12/admin')
@UseGuards(AccessTokenAuthGuard, RolesGuard)
class AdminPermissionFixtureController {
  @Get()
  @Roles(UserRole.ADMIN)
  public get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Readonly<{ userId: string }> {
    return { userId: principal.userId };
  }
}

async function run(): Promise<void> {
  const environment = parseDatabaseEnvironment(process.env);
  const database = `skyroute_m12_verify_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const adminConnection = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  let created = false;
  let dataSource: DataSource | undefined;
  let app: INestApplication | undefined;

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
    const auditIndexes = rows<IndexRow>(await dataSource.query('SHOW INDEX FROM audit_logs'));
    assert.ok(auditIndexes.some((row) => row.Key_name === 'idx_audit_logs_request_id'));
    for (let reverted = 0; reverted < 10; reverted += 1) {
      const auditTableCount = count(
        await dataSource.query(
          `SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs'`,
        ),
      );
      if (auditTableCount === 0) break;
      await dataSource.undoLastMigration();
    }
    assert.equal(
      count(
        await dataSource.query(
          `SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs'`,
        ),
      ),
      0,
    );
    await dataSource.runMigrations();

    const user = Object.assign(new User(), {
      email: `m12-user-${randomUUID()}@example.test`,
      passwordHash: 'not-a-credential',
      displayName: 'M12 User',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });
    const administrator = Object.assign(new User(), {
      email: `m12-admin-${randomUUID()}@example.test`,
      passwordHash: 'not-a-credential',
      displayName: 'M12 Admin',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });
    const users = await dataSource.getRepository(User).save([user, administrator]);
    const verifiedUser = users.find((candidate) => candidate.role === UserRole.USER);
    const verifiedAdmin = users.find((candidate) => candidate.role === UserRole.ADMIN);
    assert.ok(verifiedUser !== undefined && verifiedAdmin !== undefined);

    const tokenService = new TokenService({
      accessSecret: 'm12-verifier-access-secret-at-least-32-characters',
      accessTtlSeconds: 900,
      refreshTtlSeconds: 3600,
    });
    const sessions = new Map([
      ['m12-user-session', { session: { id: 'm12-user-session' }, user: verifiedUser }],
      ['m12-admin-session', { session: { id: 'm12-admin-session' }, user: verifiedAdmin }],
    ]);
    const refreshSessions = {
      getAccessSession: (claims: Readonly<{ sessionId: string; userId: string }>) => {
        const session = sessions.get(claims.sessionId);
        if (session === undefined || session.user.id !== claims.userId)
          throw new InvalidAccessTokenException();
        return Promise.resolve(session);
      },
    };

    @Module({
      imports: [ObservabilityModule],
      controllers: [AdminPermissionFixtureController],
      providers: [
        AccessTokenAuthGuard,
        RolesGuard,
        AuditLogService,
        { provide: DataSource, useValue: dataSource },
        { provide: TokenService, useValue: tokenService },
        { provide: RefreshSessionService, useValue: refreshSessions },
      ],
    })
    class M12VerifierModule {}

    app = await NestFactory.create(M12VerifierModule, { logger: false });
    const middleware = app.get(CorrelationIdMiddleware);
    app.use(middleware.use.bind(middleware));
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as Readonly<{
      address(): Address | null | string;
    }>;
    const address = server.address();
    if (address === null || typeof address === 'string')
      throw new Error('Expected verifier HTTP port');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const userToken = tokenService.issueAccessToken(verifiedUser, 'm12-user-session').accessToken;
    const adminToken = tokenService.issueAccessToken(
      verifiedAdmin,
      'm12-admin-session',
    ).accessToken;
    const blocked = await fetch(`${baseUrl}/_verify/m12/admin`, {
      headers: { authorization: `Bearer ${userToken}`, 'x-correlation-id': 'm12-user-denied' },
    });
    assert.equal(blocked.status, 403);
    const allowed = await fetch(`${baseUrl}/_verify/m12/admin`, {
      headers: { authorization: `Bearer ${adminToken}`, 'x-correlation-id': 'm12-admin-allowed' },
    });
    assert.equal(allowed.status, 200);

    await dataSource.query(
      'CREATE TABLE m12_verify_mutations (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, value VARCHAR(40) NOT NULL, PRIMARY KEY (id)) ENGINE=InnoDB',
    );
    const audit = app.get(AuditLogService);
    const principal = {
      userId: verifiedAdmin.id,
      sessionId: 'm12-admin-session',
      role: UserRole.ADMIN,
    } as const;
    await app
      .get(CorrelationContextService)
      .runRequest(
        { correlationId: 'm12-audit-1', method: 'PATCH', path: '/admin/users/fixture' },
        () =>
          audit.executeRequired(
            principal,
            {
              action: AuditAction.USER_STATUS_CHANGED,
              entityType: AuditEntityType.USER,
              entityId: verifiedUser.id,
              before: { status: 'ACTIVE' },
              after: { status: 'LOCKED' },
              changedFields: ['status'],
            },
            async (manager) => {
              await manager.query("INSERT INTO m12_verify_mutations (value) VALUES ('committed')");
            },
          ),
      );
    const logs = rows<AuditRow>(
      await dataSource.query('SELECT * FROM audit_logs WHERE request_id = ?', ['m12-audit-1']),
    );
    assert.equal(logs.length, 1);
    assert.equal(logs[0].actor_user_id, verifiedAdmin.id);
    assert.equal(logs[0].action, AuditAction.USER_STATUS_CHANGED);
    assert.match(JSON.stringify(logs[0].before_snapshot), /ACTIVE/);
    assert.match(JSON.stringify(logs[0].after_snapshot), /LOCKED/);
    assert.equal(
      count(await dataSource.query('SELECT COUNT(*) AS count FROM m12_verify_mutations')),
      1,
    );
    await assert.rejects(() =>
      dataSource!.query('DELETE FROM audit_logs WHERE id = ?', [logs[0].id]),
    );
    await assert.rejects(() =>
      audit.executeRequired(
        { ...principal, userId: '999999999999' },
        {
          action: AuditAction.USER_STATUS_CHANGED,
          entityType: AuditEntityType.USER,
          entityId: verifiedUser.id,
          before: { status: 'LOCKED' },
          after: { status: 'ACTIVE' },
          changedFields: ['status'],
        },
        async (manager) => {
          await manager.query("INSERT INTO m12_verify_mutations (value) VALUES ('rollback')");
        },
      ),
    );
    assert.equal(
      count(await dataSource.query('SELECT COUNT(*) AS count FROM m12_verify_mutations')),
      1,
    );
    await assert.rejects(() =>
      audit.executeRequired(
        principal,
        {
          action: AuditAction.USER_STATUS_CHANGED,
          entityType: AuditEntityType.USER,
          entityId: verifiedUser.id,
          before: { password: 'must-not-persist' },
          after: { status: 'LOCKED' },
          changedFields: ['status'],
        },
        () => Promise.resolve(undefined),
      ),
    );
    process.stdout.write('M12 admin and audit foundation verification passed.\n');
  } finally {
    if (app !== undefined) await app.close();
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
