export enum FlightAnalysisStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum AnalysisProgressStage {
  QUEUED = 'QUEUED',
  SNAPSHOT_VALIDATION = 'SNAPSHOT_VALIDATION',
  ROUTE_PREPARATION = 'ROUTE_PREPARATION',
  SEGMENT_PROCESSING = 'SEGMENT_PROCESSING',
  FINALIZING = 'FINALIZING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum AnalysisSegmentType {
  OUTBOUND = 'OUTBOUND',
  RETURN_HOME = 'RETURN_HOME',
}

export enum RiskFindingSeverity {
  INFO = 'INFO',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}

export enum ProviderFreshnessStatus {
  FRESH = 'FRESH',
  STALE = 'STALE',
  EXPIRED = 'EXPIRED',
  UNKNOWN = 'UNKNOWN',
}
