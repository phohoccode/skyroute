import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { JSON_REQUEST_HEADERS, type RequestWithSession } from '@web/features/auth/api/api-client';
import { analysisQueryKeys } from '@web/features/flight-plans/api/analysis-api';
import {
  flightPlanQueryKeys,
  flightPlanSelectionFilter,
} from '@web/features/flight-plans/api/flight-plan-api';

const webRoot = resolve(__dirname, '..');

describe('authenticated API boundary', () => {
  it('owns the shared request and JSON header contracts', async () => {
    const request: RequestWithSession = async <T>() => ({ ok: true }) as T;

    await expect(request<{ ok: boolean }>('/health')).resolves.toEqual({ ok: true });
    expect(JSON_REQUEST_HEADERS).toEqual({ 'content-type': 'application/json' });
  });

  it('does not make API features depend on the drone domain for request typing', () => {
    const consumers = [
      'src/features/admin/api/admin-api.ts',
      'src/features/dashboard/api/dashboard-api.ts',
      'src/features/drones/api/drone-api.ts',
      'src/features/flight-logs/api/flight-log-api.ts',
      'src/features/flight-plans/api/analysis-api.ts',
      'src/features/flight-plans/api/flight-plan-api.ts',
      'src/features/restricted-zones/api/restricted-zone-map-api.ts',
    ];

    const violations = consumers.filter((file) =>
      readFileSync(resolve(webRoot, file), 'utf8').includes('@web/features/drones/types'),
    );

    expect(violations).toEqual([]);
  });

  it('keeps shared map infrastructure outside feature internals', () => {
    const adminMap = readFileSync(
      resolve(webRoot, 'src/features/admin/components/restricted-zone-map-canvas.tsx'),
      'utf8',
    );

    expect(adminMap).toContain('@web/lib/map/maplibre-loader');
    expect(adminMap).not.toContain('@web/features/flight-plans/components/maplibre-loader');
  });
});

describe('server-state query keys', () => {
  it('uses the flight-plan owner key for shared selectors and reports', () => {
    expect(flightPlanSelectionFilter).toEqual({ page: 1, pageSize: 100 });
    expect(flightPlanQueryKeys.list(flightPlanSelectionFilter)).toEqual([
      'flight-plans',
      'list',
      { page: 1, pageSize: 100 },
    ]);
    expect(flightPlanQueryKeys.report('42')).toEqual(['flight-plans', '42', 'report']);
  });

  it('keeps restricted-zone analysis data under the analysis key factory', () => {
    expect(analysisQueryKeys.restrictedZones('17')).toEqual(['analysis', 'restricted-zones', '17']);
    expect(analysisQueryKeys.restrictedZones(null)).toEqual(['analysis', 'restricted-zones', null]);
  });
});
