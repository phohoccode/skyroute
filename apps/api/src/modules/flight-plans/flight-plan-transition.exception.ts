import { ConflictException } from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class FlightPlanTransitionException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INVALID_FLIGHT_PLAN_TRANSITION,
      message: 'Flight plan state cannot be changed',
    });
  }
}
