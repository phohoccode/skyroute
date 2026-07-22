import { createHash } from 'node:crypto';

import { FLIGHT_LOG_SCAN_CONTRACT_VERSION } from '@api/config/flight-log-malware-scan.config';

export type FlightLogScanJobPayload = Readonly<{
  contractVersion: typeof FLIGHT_LOG_SCAN_CONTRACT_VERSION;
  correlationId: string | null;
  expectedObjectKeyHash: string;
  expectedSha256: string;
  flightLogId: string;
  ownerId: string;
  sourceFileId: string;
}>;

export function flightLogScanJobId(sourceFileId: string, sha256: string): string {
  return `flight-log-source-${sourceFileId}-scan-${FLIGHT_LOG_SCAN_CONTRACT_VERSION}-${sha256.slice(0, 16)}`;
}

export function objectKeyHash(objectKey: string): string {
  return createHash('sha256').update(objectKey).digest('hex');
}
