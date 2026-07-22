import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class AnalysisInputIncompleteException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_INPUT_INCOMPLETE,
      message: 'The flight plan must have a complete route before analysis can be prepared.',
    });
  }
}

export class AnalysisRouteVersionChangedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_ROUTE_VERSION_CHANGED,
      message:
        'The flight plan route changed while the analysis input was being prepared. Try again.',
    });
  }
}

export class AnalysisDroneUnavailableException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_DRONE_UNAVAILABLE,
      message: 'The flight plan drone is unavailable for analysis.',
    });
  }
}

export class AnalysisBatteryUnavailableException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_BATTERY_UNAVAILABLE,
      message: 'The flight plan battery is unavailable for analysis.',
    });
  }
}

export class AnalysisCalculationUnavailableException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_CALCULATION_UNAVAILABLE,
      message: 'A route calculation is unavailable for the current analysis input.',
    });
  }
}

export class AnalysisSnapshotInvalidException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_SNAPSHOT_INVALID,
      message:
        'The analysis input could not be captured safely. Review the flight plan and try again.',
    });
  }
}

export class AnalysisInputOutdatedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_INPUT_OUTDATED,
      message: 'The flight plan has changed. Reload and try analysis again.',
    });
  }
}

export class AnalysisStateConflictException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_STATE_CONFLICT,
      message: 'The flight plan is not in a state that can start analysis.',
    });
  }
}

export class AnalysisJobInvalidException extends ConflictException {
  public constructor(public readonly reason: string = 'UNKNOWN') {
    super({
      code: API_ERROR_CODES.ANALYSIS_JOB_INVALID,
      message: 'The queued analysis job does not match its immutable input.',
    });
  }
}

export class AnalysisQueueUnavailableException extends ServiceUnavailableException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_QUEUE_UNAVAILABLE,
      message: 'Analysis is temporarily unavailable. Try again shortly.',
    });
  }
}

export class AnalysisRetryNotAllowedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_RETRY_NOT_ALLOWED,
      message: 'This analysis failure cannot be retried. Review the current flight plan instead.',
    });
  }
}

export class AnalysisRetryInputOutdatedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ANALYSIS_RETRY_INPUT_OUTDATED,
      message: 'The route has changed. Start analysis for the latest saved route instead.',
    });
  }
}

export class SafetyRuleSnapshotMissingException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.SAFETY_RULE_SNAPSHOT_MISSING,
      message: 'The original safety rule snapshot is unavailable. Start a new analysis.',
    });
  }
}

export class SafetyRuleSnapshotHashMismatchException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.SAFETY_RULE_SNAPSHOT_HASH_MISMATCH,
      message: 'The original safety rule snapshot failed its integrity check.',
    });
  }
}
