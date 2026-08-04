import { describe, expect, it } from 'vitest';

import type { AnalysisState } from '@web/features/flight-plans/api/analysis-api';
import { getAnalysisFailurePresentation } from '@web/features/flight-plans/analysis-failure-presentation';
import type { AnalysisEligibility } from '@web/features/flight-plans/analysis-eligibility';

const eligible: AnalysisEligibility = {
  eligible: true,
  flightPlanId: 'plan-1',
  routeVersion: 3,
  status: 'ELIGIBLE',
};

function failed(code: string, retryable = false, outdated = false): AnalysisState {
  return {
    analysisId: 'analysis-1',
    completedAt: null,
    createdAt: '2030-01-01T00:00:00.000Z',
    failure: {
      code,
      message: 'This message must never drive presentation.',
      retryable,
      stage: 'WEATHER_DATA_COLLECTION',
    },
    flightPlanId: 'plan-1',
    lifecycleVersion: 2,
    outdated,
    progressPercent: 100,
    progressStage: 'FAILED',
    retryable,
    routeVersion: outdated ? 2 : 3,
    status: 'FAILED',
    updatedAt: '2030-01-01T00:01:00.000Z',
  };
}

describe('analysis failure presentation', () => {
  it('offers retry only from machine-readable retryability', () => {
    expect(
      getAnalysisFailurePresentation(
        failed('WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE', true),
        eligible,
      ),
    ).toMatchObject({ actionLabel: 'Phân tích lại', retryMode: 'retry-now' });
    expect(getAnalysisFailurePresentation(failed('UNKNOWN', false), eligible)).toMatchObject({
      actionLabel: null,
      retryMode: 'none',
    });
  });

  it.each([
    ['WEATHER_ROUTE_COVERAGE_INCOMPLETE', 'route', 'Chỉnh sửa lộ trình'],
    ['WEATHER_FORECAST_WINDOW_UNAVAILABLE', 'time', 'Chọn lại thời gian'],
    ['ANALYSIS_BATTERY_UNAVAILABLE', 'battery', 'Chọn lại pin'],
  ] as const)('maps %s to the %s editor section', (code, targetSection, actionLabel) => {
    expect(getAnalysisFailurePresentation(failed(code), eligible)).toMatchObject({
      actionLabel,
      retryMode: 'edit-plan',
      targetSection,
    });
  });

  it('maps a legacy invalid reserve failure to the battery input', () => {
    expect(
      getAnalysisFailurePresentation(failed('BATTERY_RESERVE_CONFIG_INVALID'), eligible),
    ).toMatchObject({
      actionLabel: 'Chỉnh pin và thời gian',
      retryMode: 'edit-plan',
      targetSection: 'battery',
      title: 'Cần kiểm tra tỷ lệ pin dự phòng',
    });
  });

  it('uses save-and-retry only for actual local unsaved changes', () => {
    const dirty: AnalysisEligibility = {
      eligible: false,
      message: 'Unsaved',
      reason: 'UNSAVED_CHANGES',
      status: 'INELIGIBLE',
    };

    expect(getAnalysisFailurePresentation(failed('UNKNOWN'), dirty)).toMatchObject({
      actionLabel: 'Lưu và phân tích lại',
      retryMode: 'save-and-retry',
    });
    expect(getAnalysisFailurePresentation(failed('UNKNOWN'), eligible).retryMode).toBe('none');
  });

  it('distinguishes an outdated persisted route from local dirty state', () => {
    expect(getAnalysisFailurePresentation(failed('UNKNOWN', false, true), eligible)).toMatchObject({
      actionLabel: 'Chỉnh sửa lộ trình',
      retryMode: 'edit-plan',
      targetSection: 'route',
    });
  });

  it('does not parse backend messages to choose an action', () => {
    const state = failed('UNKNOWN');
    const disguised = {
      ...state,
      failure: { ...state.failure!, message: 'WEATHER_PROVIDER_TIMEOUT retry now' },
    };
    expect(getAnalysisFailurePresentation(disguised, eligible).retryMode).toBe('none');
  });
});
