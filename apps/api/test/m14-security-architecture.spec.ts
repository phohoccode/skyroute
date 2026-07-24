import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const sourceRoot = resolve(__dirname, '../src');

function source(path: string): string {
  return readFileSync(resolve(sourceRoot, path), 'utf8');
}

describe('M14 security architecture', () => {
  it('keeps authentication global and public routes explicit', () => {
    const authorization = source('common/auth/authorization.module.ts');

    expect(authorization).toContain('APP_GUARD');
    expect(authorization).toContain('AccessTokenAuthGuard');

    const publicControllers = [
      source('modules/auth/auth.controller.ts'),
      source('modules/health/health.controller.ts'),
      source('modules/drone-catalog/drone-models.controller.ts'),
      source('modules/flight-logs/flight-logs.controller.ts'),
    ].join('\n');
    expect(publicControllers.match(/@Public\(\)/g)?.length).toBe(8);
  });

  it('documents all raw body exceptions as strict domain parsing boundaries', () => {
    const flightPlans = source('modules/flight-plans/flight-plans.controller.ts');
    const flightPlanService = source('modules/flight-plans/flight-plans.service.ts');
    const flightLogs = source('modules/flight-logs/flight-logs.controller.ts');
    const uploadService = source('modules/flight-logs/flight-log-csv-upload.service.ts');

    expect(flightPlans).toContain('@Body() input: unknown');
    expect(flightPlanService).toContain('parseWithZodSchema(replaceWaypointsSchema, input)');
    expect(flightLogs).toContain('@Body() fields: Readonly<Record<string, unknown>>');
    expect(uploadService).toContain(
      "const allowedFields = new Set(['analysisId', 'flightPlanId', 'notes', 'schemaVersion', 'title'])",
    );
  });

  it('uses ownership predicates for every private resource family', () => {
    const ownershipSources = [
      'modules/user-drones/user-drones.service.ts',
      'modules/user-drones/batteries.service.ts',
      'modules/flight-plans/flight-plans.service.ts',
      'modules/analyses/analysis-read.service.ts',
      'modules/analyses/analysis-snapshot.service.ts',
      'modules/flight-logs/flight-logs.service.ts',
      'modules/flight-logs/flight-log-csv-upload.service.ts',
      'modules/dashboard/dashboard.service.ts',
    ].map(source);

    for (const implementation of ownershipSources) {
      expect(implementation).toMatch(/owner_id|ownerId/);
    }
    expect(ownershipSources.join('\n')).not.toContain('belongs to another user');
  });

  it('has no direct console logging or raw request entity assignment in API source', () => {
    const files = [
      'common/http/request-logging.interceptor.ts',
      'modules/auth/auth.service.ts',
      'modules/analyses/analysis-worker.service.ts',
      'modules/flight-logs/flight-log-csv-upload.service.ts',
    ].map(source);
    const implementation = files.join('\n');

    expect(implementation).not.toMatch(/console\.(?:log|error|warn|debug)/);
    expect(implementation).not.toMatch(/repository\.create\(req\.body\)/);
    expect(implementation).not.toMatch(/Object\.assign\([^,]+,\s*(?:req\.body|dto|input)\)/);
  });

  it('keeps Redis-backed limits on auth, analysis, route calculation, and uploads', () => {
    const auth = source('modules/auth/auth.controller.ts');
    for (const action of ['REGISTER', 'LOGIN', 'REFRESH', 'CHANGE_PASSWORD']) {
      expect(auth).toContain(`@AuthRateLimit('${action}')`);
    }

    const analysis = source('modules/analyses/analysis.controller.ts');
    expect(analysis).toContain("@SecurityRateLimit('ANALYSIS_CREATE')");
    expect(analysis).toContain("@SecurityRateLimit('ANALYSIS_RETRY')");
    expect(analysis.match(/@SecurityRateLimit\('ANALYSIS_AUXILIARY'\)/g)?.length).toBe(2);

    const flightPlans = source('modules/flight-plans/flight-plans.controller.ts');
    expect(flightPlans).toContain("@SecurityRateLimit('ANALYSIS_AUXILIARY')");
    const flightLogs = source('modules/flight-logs/flight-logs.controller.ts');
    expect(flightLogs.indexOf("@SecurityRateLimit('FLIGHT_LOG_UPLOAD')")).toBeLessThan(
      flightLogs.indexOf("@UseInterceptors(FileInterceptor('file'))"),
    );
    const restrictedZones = source('modules/admin/admin-restricted-zones.controller.ts');
    expect(restrictedZones.match(/@SecurityRateLimit\('RESTRICTED_ZONE_IMPORT'\)/g)?.length).toBe(
      2,
    );
  });
});
