import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { AccessTokenAuthGuard } from '../src/common/auth/access-token-auth.guard';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { CorrelationIdMiddleware } from '../src/common/http/correlation-id.middleware';
import { ObservabilityModule } from '../src/common/observability.module';
import { environmentFilePaths, parseDatabaseEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { AdminSafetyRulesController } from '../src/modules/admin/admin-safety-rules.controller';
import { AdminSafetyRulesService } from '../src/modules/admin/admin-safety-rules.service';
import { AdminSensitiveActionGuard } from '../src/modules/audit/admin-sensitive-action.guard';
import { AuditLogService } from '../src/modules/audit/audit-log.service';
import { InvalidAccessTokenException } from '../src/modules/auth/auth.exceptions';
import { RefreshSessionService } from '../src/modules/auth/services/refresh-session.service';
import { TokenService } from '../src/modules/auth/services/token.service';
import { SafetyRuleDraftValidator } from '../src/modules/safety-rules/safety-rule-draft-validator.service';
import { SafetyRuleResolver } from '../src/modules/safety-rules/safety-rule-resolver.service';
import {
  MVP_SCORING_SAFETY_RULE_SET,
  seedSafetyRules,
} from '../src/modules/safety-rules/safety-rule.seed';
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
type JsonResponse = Readonly<{ body: Record<string, unknown>; status: number }>;
type CountRow = Readonly<{ count: number | string }>;

function count(rows: unknown): number {
  assert.ok(Array.isArray(rows) && rows.length === 1);
  return Number((rows[0] as CountRow).count);
}

async function requestJson(
  baseUrl: string,
  token: string | null,
  path: string,
  init: RequestInit = {},
): Promise<JsonResponse> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      'x-correlation-id': `m12-safety-${randomUUID()}`,
      ...init.headers,
    },
  });
  return { body: (await response.json()) as Record<string, unknown>, status: response.status };
}

function draftBody(detail: Record<string, unknown>, effectiveFrom: string) {
  return {
    confidencePolicyVersion: detail.confidencePolicyVersion,
    description: detail.description,
    displayName: detail.displayName,
    effectiveFrom,
    effectiveUntil: null,
    policyConfig: {
      ...(detail.policyConfig as Record<string, unknown>),
      minimumScore: 82,
    },
    rules: detail.rules,
    schemaVersion: detail.schemaVersion,
    scoreFormulaVersion: detail.scoreFormulaVersion,
    statusPolicyVersion: detail.statusPolicyVersion,
    version: detail.version,
  };
}

async function run(): Promise<void> {
  const environment = parseDatabaseEnvironment(process.env);
  const database = `skyroute_m12_safety_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const adminConnection = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  let app: INestApplication | undefined;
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
    const columns = await dataSource.query<ReadonlyArray<Readonly<{ Field: string }>>>(
      'SHOW COLUMNS FROM `safety_rule_sets`',
    );
    for (const field of [
      'canonical_config',
      'policy_config',
      'score_formula_version',
      'confidence_policy_version',
      'status_policy_version',
      'revision',
      'updated_at',
    ]) {
      assert.ok(
        columns.some((column) => column.Field === field),
        `Missing ${field}`,
      );
    }
    await dataSource.undoLastMigration();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    await seedSafetyRules(dataSource);

    const users = dataSource.getRepository(User);
    const [administrator, pilot] = await users.save([
      users.create({
        archivedAt: null,
        displayName: 'Safety Rule Admin',
        email: `admin-${randomUUID()}@example.test`,
        passwordHash: 'verifier-not-a-secret',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
      users.create({
        archivedAt: null,
        displayName: 'Safety Rule Pilot',
        email: `pilot-${randomUUID()}@example.test`,
        passwordHash: 'verifier-not-a-secret',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
    ]);
    assert.ok(administrator && pilot);
    const tokens = new TokenService({
      accessSecret: 'm12-safety-rule-verifier-secret-32-chars',
      accessTtlSeconds: 900,
      refreshTtlSeconds: 3600,
    });
    const sessions = new Map([
      ['admin-session', { session: { id: 'admin-session' }, user: administrator }],
      ['user-session', { session: { id: 'user-session' }, user: pilot }],
    ]);
    const refreshSessions = {
      getAccessSession: (claims: Readonly<{ sessionId: string; userId: string }>) => {
        const value = sessions.get(claims.sessionId);
        if (!value || value.user.id !== claims.userId) throw new InvalidAccessTokenException();
        return Promise.resolve(value);
      },
    };

    @Module({
      controllers: [AdminSafetyRulesController],
      imports: [ObservabilityModule],
      providers: [
        AdminSafetyRulesService,
        SafetyRuleDraftValidator,
        SafetyRuleResolver,
        AuditLogService,
        AccessTokenAuthGuard,
        RolesGuard,
        AdminSensitiveActionGuard,
        { provide: DataSource, useValue: dataSource },
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: refreshSessions },
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: APP_GUARD, useExisting: AdminSensitiveActionGuard },
      ],
    })
    class VerifierModule {}

    app = await NestFactory.create(VerifierModule, { logger: false });
    const middleware = app.get(CorrelationIdMiddleware);
    app.use(middleware.use.bind(middleware));
    await app.listen(0, '127.0.0.1');
    const address = (
      app.getHttpServer() as unknown as { address(): Address | null | string }
    ).address();
    assert.ok(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const adminToken = tokens.issueAccessToken(administrator, 'admin-session').accessToken;
    const userToken = tokens.issueAccessToken(pilot, 'user-session').accessToken;
    assert.equal((await requestJson(baseUrl, null, '/admin/safety-rules')).status, 401);
    assert.equal((await requestJson(baseUrl, userToken, '/admin/safety-rules')).status, 403);

    assert.equal(
      (await requestJson(baseUrl, null, '/admin/safety-rules/finding-catalog')).status,
      401,
    );
    assert.equal(
      (await requestJson(baseUrl, userToken, '/admin/safety-rules/finding-catalog')).status,
      403,
    );
    const findingCatalog = await requestJson(
      baseUrl,
      adminToken,
      '/admin/safety-rules/finding-catalog',
    );
    assert.equal(findingCatalog.status, 200, JSON.stringify(findingCatalog.body));
    assert.equal(findingCatalog.body.schemaVersion, 'safety-finding-catalog-v1');
    assert.equal((findingCatalog.body.items as readonly unknown[]).length, 19);

    const list = await requestJson(baseUrl, adminToken, '/admin/safety-rules?page=1&pageSize=25');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const seeded = (list.body.items as ReadonlyArray<Record<string, unknown>>).find(
      (item) => item.version === MVP_SCORING_SAFETY_RULE_SET.version,
    );
    assert.ok(seeded);
    const oldId = String(seeded.id);
    const oldDetail = await requestJson(baseUrl, adminToken, `/admin/safety-rules/${oldId}`);
    assert.equal(oldDetail.status, 200);
    const oldReference = {
      hash: String(oldDetail.body.canonicalHash),
      id: oldId,
      version: String(oldDetail.body.version),
    };

    const version = `verify-${Date.now()}`;
    const createdVersion = await requestJson(
      baseUrl,
      adminToken,
      `/admin/safety-rules/${oldId}/actions/create-version`,
      {
        body: JSON.stringify({ expectedRevision: oldDetail.body.revision, version }),
        method: 'POST',
      },
    );
    assert.equal(createdVersion.status, 201, JSON.stringify(createdVersion.body));
    assert.equal(createdVersion.body.status, 'DRAFT');
    const draftId = String(createdVersion.body.id);
    const updateBody = draftBody(createdVersion.body, '2035-01-01T00:00:00.000Z');
    const updated = await requestJson(baseUrl, adminToken, `/admin/safety-rules/${draftId}`, {
      body: JSON.stringify({
        ...updateBody,
        version: undefined,
        expectedRevision: createdVersion.body.revision,
      }),
      method: 'PATCH',
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    const auditBeforePreview = count(
      await dataSource.query('SELECT COUNT(*) AS count FROM audit_logs'),
    );
    const preview = await requestJson(
      baseUrl,
      adminToken,
      `/admin/safety-rules/${draftId}/actions/preview`,
      {
        body: JSON.stringify({
          ...draftBody(updated.body, '2035-01-01T00:00:00.000Z'),
          expectedRevision: updated.body.revision,
        }),
        method: 'POST',
      },
    );
    assert.equal(preview.status, 201, JSON.stringify(preview.body));
    assert.equal((preview.body.validation as Record<string, unknown>).publishable, true);
    assert.match(String(preview.body.previewHash), /^[a-f0-9]{64}$/);
    assert.equal(
      count(await dataSource.query('SELECT COUNT(*) AS count FROM audit_logs')),
      auditBeforePreview,
    );
    const stale = await requestJson(
      baseUrl,
      adminToken,
      `/admin/safety-rules/${draftId}/actions/publish`,
      {
        body: JSON.stringify({
          expectedCanonicalHash: '0'.repeat(64),
          expectedRevision: updated.body.revision,
        }),
        method: 'POST',
      },
    );
    assert.equal(stale.status, 409);
    const published = await requestJson(
      baseUrl,
      adminToken,
      `/admin/safety-rules/${draftId}/actions/publish`,
      {
        body: JSON.stringify({
          expectedCanonicalHash: preview.body.previewHash,
          expectedRevision: updated.body.revision,
        }),
        method: 'POST',
      },
    );
    assert.equal(published.status, 201, JSON.stringify(published.body));
    assert.equal(published.body.status, 'PUBLISHED');

    const resolver = new SafetyRuleResolver(dataSource);
    const current = await resolver.resolveFor(new Date('2035-06-01T00:00:00.000Z'));
    assert.equal(current.id, draftId);
    assert.equal(current.configHash, preview.body.previewHash);
    const historical = await resolver.resolveExact(
      oldReference.id,
      oldReference.version,
      oldReference.hash,
    );
    assert.equal(historical.configHash, oldReference.hash);

    const archived = await requestJson(
      baseUrl,
      adminToken,
      `/admin/safety-rules/${draftId}/actions/archive`,
      {
        body: JSON.stringify({ expectedRevision: published.body.revision }),
        method: 'POST',
      },
    );
    assert.equal(archived.status, 201, JSON.stringify(archived.body));
    assert.equal(archived.body.status, 'ARCHIVED');
    const archivedExact = await resolver.resolveExact(
      draftId,
      String(archived.body.version),
      String(archived.body.canonicalHash),
    );
    assert.equal(archivedExact.status, 'ARCHIVED');
    assert.equal((await resolver.resolveFor(new Date('2035-06-01T00:00:00.000Z'))).id, oldId);

    await dataSource.query(
      "CREATE TRIGGER m12_safety_force_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced audit failure'",
    );
    const rollbackVersion = await requestJson(
      baseUrl,
      adminToken,
      `/admin/safety-rules/${draftId}/actions/create-version`,
      {
        body: JSON.stringify({
          expectedRevision: archived.body.revision,
          version: `${version}-rollback`,
        }),
        method: 'POST',
      },
    );
    assert.equal(rollbackVersion.status, 503);
    await dataSource.query('DROP TRIGGER m12_safety_force_audit_failure');
    assert.equal(
      count(
        await dataSource.query('SELECT COUNT(*) AS count FROM safety_rule_sets WHERE version=?', [
          `${version}-rollback`,
        ]),
      ),
      0,
    );
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM audit_logs WHERE action IN ('SAFETY_RULE_VERSION_CREATED','SAFETY_RULE_DRAFT_UPDATED','SAFETY_RULE_PUBLISHED','SAFETY_RULE_ARCHIVED')",
        ),
      ),
      4,
    );
    assert.deepEqual(oldReference, {
      hash: oldDetail.body.canonicalHash,
      id: oldId,
      version: oldDetail.body.version,
    });
    process.stdout.write('M12 safety rule administration verification passed.\n');
  } finally {
    if (app) await app.close();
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
