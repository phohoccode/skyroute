import {
  AnalysisProviderType,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';

export const READY_TRANSITION_POLICY_VERSION = 'mvp-v1';

export const READY_TRANSITION_POLICY = {
  minimumBatteryConfidence: 80,
  minimumSafetyConfidence: 80,
  requiredProviders: [
    AnalysisProviderType.RESTRICTED_ZONES,
    AnalysisProviderType.WEATHER,
    AnalysisProviderType.TERRAIN,
  ] as const,
  requiredProviderFreshness: ProviderFreshnessStatus.FRESH,
} as const;

export type ReadyEligibilityReason =
  | 'ANALYSIS_NOT_COMPLETED'
  | 'ANALYSIS_NOT_LATEST'
  | 'ANALYSIS_ROUTE_OUTDATED'
  | 'ANALYSIS_INPUT_OUTDATED'
  | 'ANALYSIS_RULE_VERSION_INVALID'
  | 'BLOCKING_FINDINGS_PRESENT'
  | 'UNRESOLVED_RULE_RESULTS'
  | 'SAFETY_STATUS_NOT_READY_CANDIDATE'
  | 'SAFETY_CONFIDENCE_TOO_LOW'
  | 'BATTERY_CONFIDENCE_TOO_LOW'
  | 'BATTERY_RESERVE_NOT_CONFIRMED'
  | 'PROVIDER_DATA_MISSING'
  | 'PROVIDER_DATA_STALE'
  | 'PROVIDER_DATA_EXPIRED'
  | 'PROVIDER_COVERAGE_INCOMPLETE';
