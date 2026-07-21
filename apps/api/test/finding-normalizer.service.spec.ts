import { describe, expect, it } from 'vitest';

import { FindingEvidenceValidator } from '@api/modules/safety-rules/finding-evidence-validator.service';
import { FindingNormalizer } from '@api/modules/safety-rules/finding-normalizer.service';
import type { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';

function finding(overrides: Partial<RiskFinding> = {}): RiskFinding {
  return {
    analysisSegmentId: '1',
    code: 'WEATHER_WIND_LIMIT_EXCEEDED',
    createdAt: new Date(),
    distanceMeters: null,
    findingKey: 'finding-key',
    findingMetadataVersion: 'weather-rules-mvp-v1',
    flightAnalysisId: 'analysis-1',
    id: '1',
    isBlocker: true,
    location: null,
    locationMetadata: { locationKind: 'WEATHER_SAMPLE', segmentIndex: 0 },
    message: 'Provider text is not used by normalized templates.',
    recommendation: 'Change the scheduled time.',
    restrictedZoneId: null,
    severity: 'CRITICAL',
    sourceMetadata: {
      providerName: 'OPEN_METEO',
      providerVersion: 'forecast-api-v1',
      weather: {
        cacheStatus: 'FRESH',
        conditionValue: 14,
        evaluatedAt: '2030-01-01T00:00:00.000Z',
        forecastAt: '2030-01-01T00:00:00.000Z',
        rulesVersion: 'weather-rules-mvp-v1',
        sampleKey: 'sample-1',
        targetAt: '2030-01-01T00:00:00.000Z',
        threshold: 12,
      },
    },
    ...overrides,
  } as RiskFinding;
}

describe('FindingNormalizer', () => {
  it('maps weather blocker evidence to a typed, canonical finding', () => {
    const normalized = new FindingNormalizer().normalize(finding());
    expect(normalized.category).toBe('WEATHER');
    expect(normalized.reasonCode).toBe('WIND_EXCEEDS_DRONE_LIMIT');
    expect(normalized.location).toEqual({ segmentIndex: 0, type: 'SEGMENT' });
    expect(normalized.measuredValues).toEqual([
      expect.objectContaining({ threshold: 12, unit: 'm/s', value: 14 }),
    ]);
  });

  it('rejects blocker evidence missing a source version or threshold', () => {
    const rule = {
      evidenceRequired: ['location', 'measuredValue', 'sourceVersion', 'thresholdValue'],
    };
    const normalized = new FindingNormalizer().normalize(
      finding({
        sourceMetadata: { weather: { ...finding().sourceMetadata!.weather!, threshold: null } },
      }),
    );
    expect(() => new FindingEvidenceValidator().validate(rule, normalized)).toThrow(
      'SAFETY_FINDING_EVIDENCE_INCOMPLETE',
    );
  });
});
