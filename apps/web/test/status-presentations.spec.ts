import { describe, expect, it } from 'vitest';

import { restrictedZoneTypePresentations } from '@web/components/status/airspace-status-presentations';
import { rolePresentations } from '@web/components/status/access-status-presentations';
import { freshnessStatusPresentations } from '@web/components/status/data-status-presentations';
import { severityPresentations } from '@web/components/status/severity-presentations';
import {
  adminLifecyclePresentations,
  auditResultPresentations,
  operationalAlertStatePresentations,
  providerHealthPresentations,
  readinessHealthPresentations,
  templateModerationContentStatusPresentations,
  templateModerationReportStatusPresentations,
  userStatusPresentations,
} from '@web/features/admin/status/admin-status-presentations';
import {
  dashboardAlertPresentations,
  dashboardDataStatePresentations,
  droneSourcePresentations,
} from '@web/features/dashboard/status-presentations';
import {
  flightLogMetricPresentations,
  flightLogProcessingPresentations,
  flightLogQualityPresentations,
  flightLogScanPresentations,
  flightLogSourcePresentations,
} from '@web/features/flight-logs/status-presentations';
import {
  analysisProviderPresentations,
  analysisStatusPresentations,
  flightPlanStatusPresentations,
  reportApplicabilityPresentations,
  routeCompletenessPresentations,
  safetyStatusPresentations,
  terrainSamplePresentations,
  weatherSamplePresentations,
} from '@web/features/flight-plans/status-presentations';

function expectKeys(record: object, keys: readonly string[]) {
  expect(Object.keys(record).sort()).toEqual([...keys].sort());
  expect(Object.values(record).every((item) => item.label.length > 0)).toBe(true);
}

describe('domain status presentations', () => {
  it('covers user, role and admin lifecycle source values', () => {
    expectKeys(userStatusPresentations, ['ACTIVE', 'ARCHIVED', 'LOCKED']);
    expectKeys(rolePresentations, ['ADMIN', 'USER']);
    expectKeys(adminLifecyclePresentations, ['ACTIVE', 'ARCHIVED', 'DRAFT', 'PUBLISHED']);
    expect(userStatusPresentations.LOCKED.variant).toBe('danger');
    expect(userStatusPresentations.ARCHIVED.variant).toBe('inactive');
  });

  it('keeps lifecycle separate from airspace and safety severity', () => {
    expectKeys(restrictedZoneTypePresentations, ['PROHIBITED', 'WARNING']);
    expectKeys(severityPresentations, ['BLOCKING', 'CRITICAL', 'ERROR', 'INFO', 'WARNING']);
    expect(restrictedZoneTypePresentations.PROHIBITED.variant).toBe('critical');
    expect(severityPresentations.BLOCKING.variant).toBe('critical');
    expect(adminLifecyclePresentations.ACTIVE.variant).toBe('success');
  });

  it('covers every flight plan, analysis, readiness and provider state', () => {
    expectKeys(flightPlanStatusPresentations, [
      'ANALYZED',
      'ANALYZING',
      'ANALYSIS_FAILED',
      'CANCELLED',
      'COMPLETED',
      'DRAFT',
      'READY',
    ]);
    expectKeys(analysisStatusPresentations, ['COMPLETED', 'FAILED', 'QUEUED', 'RUNNING']);
    expectKeys(safetyStatusPresentations, [
      'BLOCKED',
      'NOT_ANALYZED',
      'READY',
      'READY_CANDIDATE',
      'STALE',
      'STALE_INPUT',
      'WARNING',
    ]);
    expectKeys(analysisProviderPresentations, [
      'AVAILABLE',
      'FAILED',
      'NOT_RUN',
      'PARTIAL',
      'SUCCEEDED',
      'UNAVAILABLE',
    ]);
    expectKeys(weatherSamplePresentations, [
      'FAILED',
      'MISSING_FIELDS',
      'STALE_FALLBACK',
      'SUCCESS',
      'UNSUPPORTED',
    ]);
    expectKeys(terrainSamplePresentations, ['FAILED', 'NO_DATA', 'SUCCESS', 'UNSUPPORTED']);
    expect(flightPlanStatusPresentations.ANALYZING.variant).toBe('progress');
    expect(safetyStatusPresentations.BLOCKED.variant).toBe('critical');
  });

  it('covers freshness and report applicability without treating stale data as success', () => {
    expectKeys(freshnessStatusPresentations, [
      'EXPIRED',
      'FRESH',
      'OUTDATED_PROVIDER_DATA',
      'STALE',
      'STALE_FALLBACK',
      'UNAVAILABLE',
      'UNKNOWN',
    ]);
    expectKeys(routeCompletenessPresentations, ['COMPLETE', 'INCOMPLETE']);
    expectKeys(reportApplicabilityPresentations, ['CURRENT', 'NOT_LATEST', 'OUTDATED']);
    expect(freshnessStatusPresentations.STALE.variant).toBe('warning');
    expect(reportApplicabilityPresentations.OUTDATED.variant).toBe('warning');
  });

  it('covers flight log quality, processing, scan, source and metric states', () => {
    expectKeys(flightLogQualityPresentations, ['CONFIRMED', 'INCOMPLETE', 'INVALID']);
    expectKeys(flightLogProcessingPresentations, [
      'COMPLETED',
      'ENQUEUE_FAILED',
      'FAILED',
      'PROCESSING',
      'QUEUED',
      'VALIDATED',
    ]);
    expectKeys(flightLogScanPresentations, [
      'CLEAN',
      'INFECTED',
      'LEGACY_TRUSTED',
      'QUARANTINED',
      'SCANNING',
      'SCAN_FAILED',
      'SCAN_QUEUED',
    ]);
    expectKeys(flightLogSourcePresentations, ['CSV_UPLOAD', 'MANUAL']);
    expectKeys(flightLogMetricPresentations, [
      'CALCULATED',
      'FAILED',
      'UNAVAILABLE',
      'UNDEFINED_PERCENTAGE',
    ]);
    expect(flightLogScanPresentations.INFECTED.variant).toBe('critical');
    expect(flightLogScanPresentations.SCANNING.variant).toBe('progress');
    expect(flightLogQualityPresentations.INVALID.variant).toBe('danger');
  });

  it('covers operations, audit and dashboard states', () => {
    expectKeys(providerHealthPresentations, ['DEGRADED', 'DOWN', 'UNKNOWN', 'UP']);
    expectKeys(readinessHealthPresentations, ['NOT_READY', 'READY']);
    expectKeys(operationalAlertStatePresentations, ['ACTIVE', 'RESOLVED']);
    expectKeys(templateModerationReportStatusPresentations, ['DISMISSED', 'OPEN', 'RESOLVED']);
    expectKeys(templateModerationContentStatusPresentations, ['HIDDEN', 'REMOVED', 'VISIBLE']);
    expectKeys(auditResultPresentations, ['DENIED', 'FAILED', 'SUCCEEDED']);
    expectKeys(dashboardAlertPresentations, ['BLOCKING', 'INFO', 'WARNING']);
    expectKeys(dashboardDataStatePresentations, [
      'CURRENT',
      'NOT_ANALYZED',
      'OUTDATED_PROVIDER_DATA',
      'STALE_INPUT',
    ]);
    expectKeys(droneSourcePresentations, ['CUSTOM', 'STANDARD']);
    expect(providerHealthPresentations.DOWN.variant).toBe('critical');
    expect(operationalAlertStatePresentations.ACTIVE.variant).toBe('warning');
    expect(auditResultPresentations.DENIED.variant).toBe('warning');
  });
});
