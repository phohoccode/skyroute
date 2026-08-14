import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export type SecurityRateLimitAction =
  | 'ANALYSIS_CREATE'
  | 'ANALYSIS_RETRY'
  | 'ANALYSIS_AUXILIARY'
  | 'FLIGHT_LOG_UPLOAD'
  | 'GEOCODING_SEARCH'
  | 'RESTRICTED_ZONE_IMPORT'
  | 'TEMPLATE_REPORT';

export type SecurityRateLimitPolicy = Readonly<{
  errorCode:
    | 'ANALYSIS_RATE_LIMITED'
    | 'GEOCODING_RATE_LIMITED'
    | 'UPLOAD_RATE_LIMITED'
    | 'FLIGHT_PLAN_TEMPLATE_REPORT_RATE_LIMITED';
  limit: number;
  ttlMs: number;
}>;

export const SECURITY_RATE_LIMIT_POLICY_VERSION = 'm14-security-rate-limit-v1';

export const securityRateLimitConfig = registerAs('securityRateLimit', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    keyPrefix: environment.SECURITY_RATE_LIMIT_KEY_PREFIX,
    policyVersion: SECURITY_RATE_LIMIT_POLICY_VERSION,
    policies: {
      ANALYSIS_CREATE: {
        errorCode: 'ANALYSIS_RATE_LIMITED',
        limit: environment.ANALYSIS_RATE_LIMIT_CREATE_LIMIT,
        ttlMs: environment.ANALYSIS_RATE_LIMIT_CREATE_TTL_SECONDS * 1_000,
      },
      ANALYSIS_RETRY: {
        errorCode: 'ANALYSIS_RATE_LIMITED',
        limit: environment.ANALYSIS_RATE_LIMIT_RETRY_LIMIT,
        ttlMs: environment.ANALYSIS_RATE_LIMIT_RETRY_TTL_SECONDS * 1_000,
      },
      ANALYSIS_AUXILIARY: {
        errorCode: 'ANALYSIS_RATE_LIMITED',
        limit: environment.ANALYSIS_RATE_LIMIT_AUXILIARY_LIMIT,
        ttlMs: environment.ANALYSIS_RATE_LIMIT_AUXILIARY_TTL_SECONDS * 1_000,
      },
      FLIGHT_LOG_UPLOAD: {
        errorCode: 'UPLOAD_RATE_LIMITED',
        limit: environment.UPLOAD_RATE_LIMIT_CSV_LIMIT,
        ttlMs: environment.UPLOAD_RATE_LIMIT_CSV_TTL_SECONDS * 1_000,
      },
      GEOCODING_SEARCH: {
        errorCode: 'GEOCODING_RATE_LIMITED',
        limit: environment.GEOCODING_RATE_LIMIT_SEARCH_LIMIT,
        ttlMs: environment.GEOCODING_RATE_LIMIT_SEARCH_TTL_SECONDS * 1_000,
      },
      RESTRICTED_ZONE_IMPORT: {
        errorCode: 'UPLOAD_RATE_LIMITED',
        limit: environment.UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_LIMIT,
        ttlMs: environment.UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_TTL_SECONDS * 1_000,
      },
      TEMPLATE_REPORT: {
        errorCode: 'FLIGHT_PLAN_TEMPLATE_REPORT_RATE_LIMITED',
        limit: environment.TEMPLATE_REPORT_RATE_LIMIT_LIMIT,
        ttlMs: environment.TEMPLATE_REPORT_RATE_LIMIT_TTL_SECONDS * 1_000,
      },
    } satisfies Readonly<Record<SecurityRateLimitAction, SecurityRateLimitPolicy>>,
  } as const;
});
