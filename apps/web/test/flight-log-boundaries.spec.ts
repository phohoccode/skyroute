import { describe, expect, it } from 'vitest';

import {
  FLIGHT_LOG_POLL_INTERVAL_MS,
  getFlightLogPollInterval,
} from '@web/features/flight-logs/hooks/use-flight-log-queries';
import {
  csvUploadSchema,
  manualFlightLogSchema,
} from '@web/features/flight-logs/forms/flight-log-form-schema';
import type {
  FlightLogDetail,
  FlightLogProcessingStatus,
  FlightLogQualityStatus,
  FlightLogScanStatus,
} from '@web/features/flight-logs/types';

function pollingLog(
  scanStatus: FlightLogScanStatus,
  processingStatus: FlightLogProcessingStatus,
  qualityStatus: FlightLogQualityStatus = 'INCOMPLETE',
): FlightLogDetail {
  return {
    processing: { status: processingStatus },
    quality: { status: qualityStatus },
    securityScan: { status: scanStatus },
  } as FlightLogDetail;
}

describe('Flight Log boundaries', () => {
  it.each(['QUARANTINED', 'SCAN_QUEUED', 'SCANNING'] as const)(
    'polls while security scan status is %s',
    (status) => {
      expect(getFlightLogPollInterval(pollingLog(status, 'COMPLETED'))).toBe(
        FLIGHT_LOG_POLL_INTERVAL_MS,
      );
    },
  );

  it.each(['QUEUED', 'PROCESSING', 'VALIDATED'] as const)(
    'polls while processing status is %s',
    (status) => {
      expect(getFlightLogPollInterval(pollingLog('CLEAN', status))).toBe(
        FLIGHT_LOG_POLL_INTERVAL_MS,
      );
    },
  );

  it.each([
    ['CLEAN', 'COMPLETED'],
    ['INFECTED', 'FAILED'],
    ['SCAN_FAILED', 'ENQUEUE_FAILED'],
    ['LEGACY_TRUSTED', 'COMPLETED'],
  ] as const)('stops polling for terminal scan %s and processing %s', (scan, processing) => {
    expect(getFlightLogPollInterval(pollingLog(scan, processing))).toBe(false);
  });

  it('does not poll before detail data exists', () => {
    expect(getFlightLogPollInterval(undefined)).toBe(false);
  });

  it.each(['CONFIRMED', 'INVALID'] as const)(
    'stops polling for terminal quality status %s even if scan is still active',
    (qualityStatus) => {
      expect(getFlightLogPollInterval(pollingLog('SCANNING', 'PROCESSING', qualityStatus))).toBe(
        false,
      );
    },
  );

  it('keeps manual and CSV validation schemas independent', () => {
    const manual = manualFlightLogSchema.safeParse({
      actualBatteryEndPercent: '30',
      actualBatteryStartPercent: '20',
      actualDistanceMeters: '-1',
      analysisId: '',
      endedAt: '2026-07-21T11:00',
      flightPlanId: 'plan-1',
      notes: '',
      startedAt: '2026-07-21T12:00',
      title: 'Manual log',
    });
    const csv = csvUploadSchema.safeParse({
      file: null,
      flightPlanId: '',
      notes: '',
      title: '',
    });

    expect(manual.success).toBe(false);
    expect(csv.success).toBe(false);
    if (!manual.success) {
      expect(manual.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(['endedAt', 'actualDistanceMeters', 'actualBatteryEndPercent']),
      );
    }
    if (!csv.success) {
      expect(csv.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(['file', 'flightPlanId']),
      );
    }
  });
});
