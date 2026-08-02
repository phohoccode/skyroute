import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class FlightLogNotFoundException extends NotFoundException {
  public constructor() {
    super({ code: API_ERROR_CODES.FLIGHT_LOG_NOT_FOUND, message: 'Flight log was not found' });
  }
}
export class FlightLogPlanNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_PLAN_NOT_FOUND,
      message: 'Flight plan was not found',
    });
  }
}
export class FlightLogAnalysisNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_ANALYSIS_NOT_FOUND,
      message: 'Analysis was not found',
    });
  }
}
export class FlightLogAnalysisPlanMismatchException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_ANALYSIS_PLAN_MISMATCH,
      message: 'Analysis does not belong to this flight plan',
    });
  }
}
export class FlightLogAnalysisNotCompletedException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_ANALYSIS_NOT_COMPLETED,
      message: 'Analysis must be completed before it can be linked to a Flight Log',
    });
  }
}
export class FlightLogAnalysisRouteVersionMismatchException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_ANALYSIS_ROUTE_VERSION_MISMATCH,
      message: 'Analysis route version does not match the selected Flight Plan',
    });
  }
}
export class FlightLogPredictionDataIncompleteException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_PREDICTION_DATA_INCOMPLETE,
      message: 'Analysis does not contain all comparable prediction metrics',
    });
  }
}
export class FlightLogInvalidTimestampRangeException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_INVALID_TIMESTAMP_RANGE,
      message: 'Flight end time must follow start time and match the duration when supplied',
    });
  }
}
export class FlightLogInvalidBatteryRangeException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_INVALID_BATTERY_RANGE,
      message: 'Battery start percentage must not be lower than battery end percentage',
    });
  }
}
export class FlightLogConfirmationIncompleteException extends ConflictException {
  public constructor(reasons: readonly string[]) {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_CONFIRMATION_INCOMPLETE,
      message: 'Complete the required actual-flight and prediction fields before confirmation',
      details: reasons,
    });
  }
}
export class FlightLogStatusTransitionInvalidException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_STATUS_TRANSITION_INVALID,
      message: 'This quality status transition is not allowed',
    });
  }
}
export class FlightLogUploadFileRequiredException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_FILE_REQUIRED,
      message: 'A CSV file is required',
    });
  }
}
export class FlightLogUploadMultipleFilesException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_MULTIPLE_FILES,
      message: 'Upload exactly one CSV file',
    });
  }
}
export class FlightLogUploadTooLargeException extends PayloadTooLargeException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_TOO_LARGE,
      message: 'The CSV file is too large',
    });
  }
}
export class FlightLogUploadFilenameInvalidException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_FILENAME_INVALID,
      message: 'The CSV filename is invalid',
    });
  }
}
export class FlightLogUploadMimeUnsupportedException extends UnsupportedMediaTypeException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_MIME_UNSUPPORTED,
      message: 'The file must be a CSV text file',
    });
  }
}
export class FlightLogCsvSchemaUnsupportedException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_CSV_SCHEMA_UNSUPPORTED,
      message: 'The CSV schema version is unsupported',
    });
  }
}
export class FlightLogCsvValidationException extends HttpException {
  public constructor(details: readonly string[], status = HttpStatus.UNPROCESSABLE_ENTITY) {
    super(
      {
        code: API_ERROR_CODES.FLIGHT_LOG_CSV_VALIDATION_FAILED,
        details,
        message: 'CSV validation failed',
      },
      status,
    );
  }
}
export class FlightLogSourceStorageFailedException extends UnprocessableEntityException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_SOURCE_STORAGE_FAILED,
      message: 'Flight Log file storage failed',
    });
  }
}
export class FlightLogSourceIntegrityFailedException extends UnprocessableEntityException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_SOURCE_INTEGRITY_FAILED,
      message: 'Flight Log file integrity verification failed',
    });
  }
}
export class FlightLogUploadPersistenceFailedException extends UnprocessableEntityException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_PERSISTENCE_FAILED,
      message: 'Flight Log upload could not be saved',
    });
  }
}
export class FlightLogUploadCleanupFailedException extends UnprocessableEntityException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_CLEANUP_FAILED,
      message: 'Flight Log upload cleanup failed',
    });
  }
}
export class FlightLogProcessingEnqueueFailedException extends ServiceUnavailableException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_LOG_PROCESSING_ENQUEUE_FAILED,
      message: 'Flight Log processing is temporarily unavailable. Please retry the upload.',
    });
  }
}
