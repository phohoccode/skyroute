import { describe, expect, it } from 'vitest';

import {
  analysisProgressStages,
  analysisStagePresentations,
  getAnalysisProviderLabel,
  getAnalysisStagePresentation,
  getReadyEligibilityReasonMessage,
  getReportDisclaimerMessage,
  readyEligibilityReasonMessages,
  readyEligibilityReasons,
} from '@web/features/flight-plans/analysis-presentations';
import {
  flightLogCsvIssueLabels,
  flightLogMetricLabels,
  getFlightLogCsvIssueLabel,
  getFlightLogMetricLabel,
  getFlightLogProcessingFailureMessage,
  getFlightLogQualityReasonLabel,
} from '@web/features/flight-logs/status-presentations';
import {
  getOperationalAlertDescription,
  getOperationalAlertTitle,
  getOperationsComponentLabel,
  getReadinessMessage,
  getRuntimeErrorTitle,
  getSafetyRuleCategoryLabel,
  getSafetyRuleEvaluatorLabel,
} from '@web/features/admin/presentation/admin-code-presentations';
import {
  getBatteryFactorLabel,
  getFindingMessage,
  getFindingRecommendation,
} from '@web/content/vi/domain-messages';
import { getStatusLabel } from '@web/content/vi/common';

describe('internal-code presentation catalogs', () => {
  it('covers every analysis stage and READY eligibility reason', () => {
    expect(Object.keys(analysisStagePresentations).sort()).toEqual(
      [...analysisProgressStages].sort(),
    );
    expect(Object.keys(readyEligibilityReasonMessages).sort()).toEqual(
      [...readyEligibilityReasons].sort(),
    );
    expect(getReadyEligibilityReasonMessage('PROVIDER_DATA_STALE')).toBe(
      'Một số dữ liệu đầu vào cần được cập nhật.',
    );
  });

  it('uses safe domain fallbacks without echoing unknown backend values', () => {
    const rawCodes = [
      getStatusLabel('NEW_BACKEND_STATUS'),
      getFindingMessage('NEW_FINDING_CODE', 'Provider stack trace'),
      getFindingRecommendation('NEW_FINDING_CODE', 'Internal recommendation'),
      getBatteryFactorLabel('newFactor'),
      getAnalysisStagePresentation('NEW_STAGE').title,
      getReadyEligibilityReasonMessage('NEW_READY_REASON'),
      getAnalysisProviderLabel('NEW_PROVIDER'),
      getFlightLogMetricLabel('NEW_METRIC'),
      getFlightLogCsvIssueLabel('NEW_CSV_ISSUE'),
      getFlightLogQualityReasonLabel('NEW_QUALITY_REASON'),
      getFlightLogProcessingFailureMessage('database_password=secret'),
      getOperationsComponentLabel('NEW_COMPONENT'),
      getOperationalAlertTitle('NEW_ALERT'),
      getOperationalAlertDescription('NEW_ALERT'),
      getReadinessMessage('NEW_READINESS_CODE'),
      getRuntimeErrorTitle('NEW_RUNTIME_ERROR'),
      getSafetyRuleCategoryLabel('NEW_CATEGORY'),
      getSafetyRuleEvaluatorLabel('NEW_EVALUATOR'),
      getReportDisclaimerMessage('Internal English disclaimer'),
    ].join(' ');

    for (const code of [
      'NEW_BACKEND_STATUS',
      'NEW_FINDING_CODE',
      'Provider stack trace',
      'NEW_PROVIDER',
      'database_password=secret',
    ]) {
      expect(rawCodes).not.toContain(code);
    }
  });

  it('covers all stable flight-log metric and CSV issue codes', () => {
    expect(Object.keys(flightLogMetricLabels)).toEqual([
      'BATTERY_CONSUMPTION',
      'BATTERY_REMAINING',
      'DISTANCE',
      'DURATION',
    ]);
    expect(Object.keys(flightLogCsvIssueLabels)).toHaveLength(28);
    expect(getFlightLogCsvIssueLabel('CSV_GPS_JUMP_SUSPECTED')).toContain('vị trí');
  });

  it('keeps technical identifiers available only through explicit Admin presentation paths', () => {
    expect(getOperationsComponentLabel('MYSQL')).toBe('MySQL');
    expect(getOperationalAlertTitle('QUEUE_DOWN_flight-analysis')).toBe('Hàng đợi không khả dụng');
    expect(getSafetyRuleCategoryLabel('RESTRICTED_ZONE')).toBe('Khu vực hạn chế');
    expect(getSafetyRuleEvaluatorLabel('WEATHER_GUST_LIMIT')).toBe('Giới hạn gió giật');
  });
});
