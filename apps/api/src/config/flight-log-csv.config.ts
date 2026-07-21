import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const flightLogCsvConfig = registerAs('flightLogCsv', () => {
  const environment = parseApplicationEnvironment(process.env);

  return { maxFileBytes: environment.FLIGHT_LOG_CSV_MAX_FILE_BYTES } as const;
});
