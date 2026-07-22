import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  adminStatusActionSchema,
  droneModelActionSchema,
} from '@api/modules/admin/admin-management.dto';
import {
  restrictedZoneActionSchema,
  restrictedZoneImportSchema,
} from '@api/modules/admin/admin-restricted-zones.dto';
import {
  safetyRuleActionSchema,
  safetyRuleDraftSchema,
} from '@api/modules/admin/admin-safety-rules.dto';
import { analysisRequestSchema } from '@api/modules/analyses/dto/analysis-request.dto';
import { updateProfileSchema } from '@api/modules/auth/dto/update-profile.dto';
import { createFlightLogSchema } from '@api/modules/flight-logs/dto/flight-log.dto';
import {
  createFlightPlanSchema,
  replaceWaypointsSchema,
} from '@api/modules/flight-plans/dto/flight-plan.dto';
import { createBatterySchema } from '@api/modules/user-drones/dto/battery.dto';
import { createUserDroneSchema } from '@api/modules/user-drones/dto/create-user-drone.dto';

const now = '2026-07-22T00:00:00.000Z';

const cases: ReadonlyArray<
  readonly [name: string, schema: ZodType, valid: Readonly<Record<string, unknown>>, field: string]
> = [
  ['profile role', updateProfileSchema, { displayName: 'Pilot' }, 'role'],
  [
    'drone owner',
    createUserDroneSchema,
    {
      displayName: 'Survey drone',
      customSpecs: {
        cruiseSpeedMps: 10,
        maxSpeedMps: 15,
        maxWindSpeedMps: 8,
        nominalFlightMinutes: 25,
        weightKg: 1.5,
      },
    },
    'ownerId',
  ],
  [
    'battery lifecycle',
    createBatterySchema,
    { capacityMilliampHours: 5000, name: 'Battery A' },
    'archivedAt',
  ],
  [
    'flight-plan owner',
    createFlightPlanSchema,
    {
      batteryId: '2',
      name: 'Private plan',
      scheduledAt: now,
      userDroneId: '1',
    },
    'ownerId',
  ],
  [
    'waypoint server route version',
    replaceWaypointsSchema,
    { expectedRouteVersion: 0, waypoints: [] },
    'routeVersion',
  ],
  ['analysis result', analysisRequestSchema, { expectedRouteVersion: 0 }, 'status'],
  [
    'flight-log storage key',
    createFlightLogSchema,
    { flightPlanId: '1', startedAt: now, title: 'Flight' },
    'storageKey',
  ],
  [
    'Admin user actor',
    adminStatusActionSchema,
    { expectedUpdatedAt: now, reasonCode: 'SECURITY' },
    'actorId',
  ],
  [
    'Admin Drone Model publish state',
    droneModelActionSchema,
    { expectedUpdatedAt: now },
    'publishedAt',
  ],
  ['Restricted Zone actor', restrictedZoneActionSchema, { expectedUpdatedAt: now }, 'actorId'],
  [
    'Restricted Zone import audit action',
    restrictedZoneImportSchema,
    { geoJson: {} },
    'auditAction',
  ],
  ['Safety Rule actor', safetyRuleActionSchema, { expectedRevision: 1 }, 'actorId'],
];

describe('M14 mutation allowlists', () => {
  it.each(cases)('rejects mass assignment of %s', (_name, schema, valid, field) => {
    const result = schema.safeParse({ ...valid, [field]: 'attacker-controlled' });

    expect(result.success).toBe(false);
  });

  it('rejects nested unknown fields in Safety Rule drafts', () => {
    const result = safetyRuleDraftSchema.safeParse({
      confidencePolicyVersion: 'v1',
      description: 'MVP safety policy',
      displayName: 'MVP rules',
      effectiveFrom: now,
      effectiveUntil: null,
      policyConfig: {
        baseScore: 100,
        categoryCaps: {
          BATTERY: 30,
          DATA_QUALITY: 20,
          RESTRICTED_ZONE: 40,
          SYSTEM: 20,
          TERRAIN: 20,
          WEATHER: 30,
          actorId: 'attacker',
        },
        minimumConfidence: 0.5,
        minimumScore: 60,
      },
      rules: [],
      schemaVersion: 'v1',
      scoreFormulaVersion: 'v1',
      statusPolicyVersion: 'v1',
      version: 'v1',
    });

    expect(result.success).toBe(false);
  });
});
