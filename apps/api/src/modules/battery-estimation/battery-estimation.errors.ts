export const batteryEstimationErrorCodes = [
  'BATTERY_ESTIMATION_INPUT_INVALID',
  'BATTERY_NOMINAL_FLIGHT_TIME_UNAVAILABLE',
  'BATTERY_HEALTH_INVALID',
  'BATTERY_FORMULA_CONFIG_INVALID',
  'BATTERY_FACTOR_INPUT_INVALID',
  'BATTERY_ESTIMATION_NUMERIC_INVALID',
  'BATTERY_FORMULA_INVARIANT_FAILED',
  'BATTERY_RESERVE_CONFIG_INVALID',
  'BATTERY_TIMELINE_INVALID',
  'BATTERY_ESTIMATION_UNAVAILABLE',
  'BATTERY_RESULT_PERSISTENCE_FAILED',
] as const;

export type BatteryEstimationErrorCode = (typeof batteryEstimationErrorCodes)[number];

export class BatteryEstimationError extends Error {
  public constructor(
    public readonly code: BatteryEstimationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BatteryEstimationError';
  }
}
