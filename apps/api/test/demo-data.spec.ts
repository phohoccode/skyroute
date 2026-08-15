import { describe, expect, it } from 'vitest';

import {
  demoBatteries,
  demoDrones,
  demoPlans,
  demoTemplates,
  demoTemplateUses,
  demoUsers,
  validateDemoManifest,
} from '../scripts/demo-data.manifest';
import {
  assertDemoSeedAllowed,
  demoNonSeededDomains,
  getDemoSeedPassword,
  isDemoEmail,
} from '../scripts/demo-data.service';

describe('demo data manifest', () => {
  it('contains deterministic, relationally valid scenarios', () => {
    expect(validateDemoManifest).not.toThrow();
    expect(demoUsers).toHaveLength(5);
    expect(demoDrones).toHaveLength(5);
    expect(demoBatteries).toHaveLength(8);
    expect(demoPlans).toHaveLength(12);
    expect(demoTemplates).toHaveLength(5);
  });

  it('keeps every consumer plan on consumer-owned equipment', () => {
    for (const usage of demoTemplateUses) {
      const plan = demoPlans.find((item) => item.key === usage.consumerPlanKey);
      const template = demoTemplates.find((item) => item.key === usage.templateKey);
      const drone = demoDrones.find((item) => item.key === plan?.droneKey);
      const battery = demoBatteries.find((item) => item.key === plan?.batteryKey);

      expect(plan).toBeDefined();
      expect(template).toBeDefined();
      expect(plan?.ownerKey).not.toBe(template?.authorKey);
      expect(drone?.ownerKey).toBe(plan?.ownerKey);
      expect(battery?.droneKey).toBe(plan?.droneKey);
    }
  });

  it('uses fictional demo identities without junk labels', () => {
    const serialized = JSON.stringify({ demoPlans, demoTemplates, demoUsers }).toLowerCase();
    expect(demoUsers.every((user) => isDemoEmail(user.email))).toBe(true);
    expect(serialized).not.toMatch(/lorem ipsum|\baaa\b|\btest1\b/);
  });

  it('does not define future recommendation or fabricated derived data', () => {
    const serialized = JSON.stringify({ demoPlans, demoTemplates }).toLowerCase();
    expect(serialized).not.toMatch(/nearby|similar route|trending|personalized recommendation/);
    expect(demoNonSeededDomains.analysis).toContain('NOT_SEEDED');
    expect(demoNonSeededDomains.redisJobs).toContain('NOT_SEEDED');
    expect(demoNonSeededDomains.ratingsAndReviews).toContain('NOT_SEEDED');
  });
});

describe('demo seed guard', () => {
  it('requires explicit opt-in', () => {
    expect(() => assertDemoSeedAllowed({ NODE_ENV: 'development' })).toThrow(
      'ALLOW_DEMO_SEED=true',
    );
    expect(() =>
      assertDemoSeedAllowed({ ALLOW_DEMO_SEED: 'true', NODE_ENV: 'development' }),
    ).not.toThrow();
  });

  it('always blocks production', () => {
    expect(() =>
      assertDemoSeedAllowed({ ALLOW_DEMO_SEED: 'true', NODE_ENV: 'production' }),
    ).toThrow('NODE_ENV=production');
  });

  it('requires a password matching the application policy', () => {
    expect(() => getDemoSeedPassword({ DEMO_SEED_PASSWORD: 'weak' })).toThrow();
    expect(getDemoSeedPassword({ DEMO_SEED_PASSWORD: 'SkyRouteDemo123!' })).toBe(
      'SkyRouteDemo123!',
    );
  });
});
