export const flightLogQualityStatuses = ['INCOMPLETE', 'INVALID', 'CONFIRMED'] as const;
export const flightLogSourceTypes = ['MANUAL', 'CSV_UPLOAD'] as const;
export const flightLogProcessingStatuses = [
  'VALIDATED',
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'ENQUEUE_FAILED',
] as const;
export const flightLogScanStatuses = [
  'LEGACY_TRUSTED',
  'QUARANTINED',
  'SCAN_QUEUED',
  'SCANNING',
  'CLEAN',
  'INFECTED',
  'SCAN_FAILED',
] as const;

export type FlightLogQualityStatus = (typeof flightLogQualityStatuses)[number];
export type FlightLogSourceType = (typeof flightLogSourceTypes)[number];
export type FlightLogProcessingStatus = (typeof flightLogProcessingStatuses)[number];
export type FlightLogScanStatus = (typeof flightLogScanStatuses)[number];
export type FlightLogScanAssurance =
  'LEGACY_TRUSTED' | 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE';

export type FlightLogMetric = Readonly<{
  absoluteError: string | null;
  actualValue: string | null;
  calculationVersion: string;
  code: string;
  percentageError: string | null;
  predictedValue: string | null;
  qualityEligible: boolean;
  status: 'CALCULATED' | 'FAILED' | 'UNAVAILABLE' | 'UNDEFINED_PERCENTAGE';
  unit: string;
}>;

export type FlightLog = Readonly<{
  actual: Readonly<{
    batteryConsumedPercent: string | null;
    batteryEndPercent: string | null;
    batteryStartPercent: string | null;
    distanceMeters: string | null;
    durationSeconds: string | null;
    endedAt: string | null;
    startedAt: string;
  }>;
  analysisId: string | null;
  createdAt: string;
  flightPlan: Readonly<{ id: string; name: string; routeVersion: number }>;
  flightPlanId: string;
  id: string;
  notes: string | null;
  predictionAvailable: boolean;
  predictionSelectionSource: 'EXPLICIT' | 'NONE' | 'READY_PROVENANCE';
  predictionSnapshot: Readonly<{
    analysisCompletedAt: string | null;
    analysisId: string;
    batteryFormulaVersion: string | null;
    inputHash: string;
    predictedBatteryConsumptionPercent: string | null;
    predictedBatteryRemainingPercent: string | null;
    predictedDistanceMeters: string | null;
    predictedDurationSeconds: string | null;
    routeVersion: number;
    ruleVersion: string;
    version: string;
  }> | null;
  processing: Readonly<{
    completedAt: string | null;
    failureCode: string | null;
    revision: number;
    startedAt: string | null;
    status: FlightLogProcessingStatus;
    summary: Readonly<Record<string, unknown>>;
  }> | null;
  quality: Readonly<{
    notes: string | null;
    reasonCode: string;
    source: 'SYSTEM' | 'USER' | 'VALIDATOR';
    status: FlightLogQualityStatus;
    updatedAt: string;
  }>;
  securityScan: Readonly<{
    assurance: FlightLogScanAssurance;
    completedAt: string | null;
    parsingStarted: boolean;
    reasonCode: string | null;
    retryAvailable: false;
    startedAt: string | null;
    status: FlightLogScanStatus;
  }> | null;
  sourceType: FlightLogSourceType;
  title: string;
  updatedAt: string;
}>;

export type FlightLogDetail = FlightLog &
  Readonly<{
    confirmationEligibility: Readonly<{
      primaryReason: FlightLogConfirmationReasonCode | null;
      reasons: readonly FlightLogConfirmationReasonCode[];
      status: 'BLOCKED' | 'ELIGIBLE' | 'PROCESSING';
    }>;
    metrics: readonly FlightLogMetric[];
    readyForConfirmation: boolean;
    sampleCount: number;
    sourceFile: Readonly<{
      checksumPrefix: string;
      filename: string;
      schemaVersion: string;
      sizeBytes: number;
      uploadedAt: string;
    }> | null;
    validationSummary: Readonly<Record<string, unknown>>;
  }>;

export type FlightLogConfirmationReasonCode =
  | 'ACTUAL_BATTERY_MISSING'
  | 'ACTUAL_DISTANCE_MISSING'
  | 'ACTUAL_DURATION_MISSING'
  | 'ANALYSIS_ROUTE_VERSION_MISMATCH'
  | 'CSV_PROCESSING_INCOMPLETE'
  | 'CSV_SECURITY_SCAN_INCOMPLETE'
  | 'GPS_ANOMALY_REVIEW_REQUIRED'
  | 'MISSING_ANALYSIS'
  | 'MISSING_PREDICTED_DATA';

export type FlightLogAnalysisOptionReason =
  'ANALYSIS_NOT_COMPLETED' | 'ANALYSIS_ROUTE_VERSION_MISMATCH' | 'MISSING_PREDICTED_DATA';

export type FlightLogAnalysisOption = Readonly<{
  analysisId: string;
  completedAt: string | null;
  createdAt: string;
  predictedMetricsAvailable: boolean;
  reasonCodes: readonly FlightLogAnalysisOptionReason[];
  recommended: boolean;
  routeVersion: number;
  selectable: boolean;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
}>;

export type FlightLogAnalysisOptions = Readonly<{
  flightPlan: Readonly<{ id: string; name: string; routeVersion: number }>;
  items: readonly FlightLogAnalysisOption[];
}>;

export type FlightLogListFilter = Readonly<{
  flightPlanId?: string;
  from?: string;
  page: number;
  pageSize: number;
  processingStatus?: FlightLogProcessingStatus;
  qualityStatus?: FlightLogQualityStatus;
  search?: string;
  sourceType?: FlightLogSourceType;
  to?: string;
}>;

export type FlightLogListResponse = Readonly<{
  items: readonly FlightLog[];
  page: number;
  pageSize: number;
  total: number;
}>;

export type ManualFlightLogInput = Readonly<{
  actualBatteryEndPercent?: number;
  actualBatteryStartPercent?: number;
  actualDistanceMeters?: number;
  analysisId?: string | null;
  endedAt?: string;
  flightPlanId: string;
  notes?: string;
  startedAt: string;
  title: string;
}>;

export type CsvSchema = Readonly<{
  maxFileBytes: number;
  requiredHeaders: readonly string[];
  version: string;
}>;
