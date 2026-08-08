import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const geocodingConfig = registerAs('geocoding', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    apiBaseUrl: environment.GEOCODING_API_BASE_URL,
    apiKey: environment.GEOCODING_API_KEY,
    countryBias: environment.GEOCODING_COUNTRY_BIAS,
    provider: environment.GEOCODING_PROVIDER,
    requestTimeoutMs: environment.GEOCODING_REQUEST_TIMEOUT_MS,
  } as const;
});
