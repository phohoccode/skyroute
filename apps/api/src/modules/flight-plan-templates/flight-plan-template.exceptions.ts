import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class FlightPlanTemplateNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_NOT_FOUND,
      message: 'Flight plan template was not found',
    });
  }
}

export class FlightPlanTemplateSourceIncompleteException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_SOURCE_INCOMPLETE,
      message: 'A template requires a complete Home Point and waypoint route',
    });
  }
}

export class FlightPlanTemplateStateConflictException extends ConflictException {
  public constructor(message = 'Flight plan template state does not allow this action') {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_STATE_CONFLICT,
      message,
    });
  }
}

export class FlightPlanTemplateSaveNotAllowedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_SAVE_NOT_ALLOWED,
      message: 'Only published templates owned by another user can be saved',
    });
  }
}

export class FlightPlanTemplatePendingVersionExistsException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_PENDING_VERSION_EXISTS,
      message: 'This template already has a pending route version',
    });
  }
}

export class FlightPlanTemplateVersionNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_VERSION_NOT_FOUND,
      message: 'Flight plan template version was not found',
    });
  }
}

export class FlightPlanTemplateMediaNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_MEDIA_NOT_FOUND,
      message: 'Flight plan template media was not found',
    });
  }
}

export class FlightPlanTemplateMediaInvalidException extends BadRequestException {
  public constructor(message = 'The image file is invalid or unsupported') {
    super({ code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_MEDIA_INVALID, message });
  }
}

export class FlightPlanTemplateMediaLimitExceededException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_MEDIA_LIMIT_EXCEEDED,
      message: 'This template has reached its image limit',
    });
  }
}

export class FlightPlanTemplateMediaStorageException extends ServiceUnavailableException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_MEDIA_STORAGE_FAILED,
      message: 'Template image storage is temporarily unavailable',
    });
  }
}

export class FlightPlanTemplateRatingNotAllowedException extends ConflictException {
  public constructor(message = 'This account is not eligible to rate this template') {
    super({ code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_RATING_NOT_ALLOWED, message });
  }
}

export class FlightPlanTemplateRatingVersionNotEligibleException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_RATING_VERSION_NOT_ELIGIBLE,
      message: 'The selected template version has not been used by this account',
    });
  }
}

export class FlightPlanTemplateReportNotAllowedException extends ConflictException {
  public constructor(message = 'This content cannot be reported') {
    super({ code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_REPORT_NOT_ALLOWED, message });
  }
}

export class FlightPlanTemplateReportAlreadyOpenException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_REPORT_ALREADY_OPEN,
      message: 'An open report already exists for this content',
    });
  }
}

export class FlightPlanTemplateReportNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_REPORT_NOT_FOUND,
      message: 'Report was not found',
    });
  }
}

export class FlightPlanTemplateReviewNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_REVIEW_NOT_FOUND,
      message: 'Review was not found',
    });
  }
}

export class FlightPlanTemplateReviewRemovedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_REVIEW_REMOVED,
      message: 'A removed review cannot be edited',
    });
  }
}

export class FlightPlanTemplateModerationConflictException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_TEMPLATE_MODERATION_CONFLICT,
      message: 'Content changed while it was being moderated. Refresh and try again.',
    });
  }
}
