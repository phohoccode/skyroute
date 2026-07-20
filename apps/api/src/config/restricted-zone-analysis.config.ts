import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const restrictedZoneAnalysisConfig = registerAs('restrictedZoneAnalysis', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    // This is an MVP route-analysis threshold, not an aviation or legal separation rule.
    warningDistanceMeters: environment.RESTRICTED_ZONE_WARNING_DISTANCE_METERS,
  } as const;
});
