import { ConflictException, NotFoundException } from '@nestjs/common';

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
