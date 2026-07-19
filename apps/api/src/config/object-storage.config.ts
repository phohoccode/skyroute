import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const objectStorageConfig = registerAs('objectStorage', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    accessKey: environment.OBJECT_STORAGE_ACCESS_KEY,
    bucket: environment.OBJECT_STORAGE_BUCKET,
    endpoint: environment.OBJECT_STORAGE_ENDPOINT,
    forcePathStyle: environment.OBJECT_STORAGE_FORCE_PATH_STYLE,
    region: environment.OBJECT_STORAGE_REGION,
    secretKey: environment.OBJECT_STORAGE_SECRET_KEY,
  } as const;
});
