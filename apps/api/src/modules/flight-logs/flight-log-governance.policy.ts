/** Flight logs are audit/comparison records, never an automatic model-calibration signal. */
export function isEligibleForAutomaticModelCalibration(): false {
  return false;
}
