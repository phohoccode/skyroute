/**
 * Conservative MVP payload limits. The specification does not define legal
 * operating limits; these bounds only protect the persisted route contract.
 */
export const WAYPOINT_VALIDATION_LIMITS = {
  altitudeMeters: { maximum: 10_000, minimum: 0 },
  hoverSeconds: { maximum: 86_400, minimum: 0 },
  speedMps: { maximum: 200, minimumExclusive: 0 },
} as const;
