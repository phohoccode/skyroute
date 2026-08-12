import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const templateMediaConfig = registerAs('templateMedia', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    maxDecodedPixels: environment.TEMPLATE_MEDIA_MAX_DECODED_PIXELS,
    maxDimensionPixels: environment.TEMPLATE_MEDIA_MAX_DIMENSION_PIXELS,
    maxFileBytes: environment.TEMPLATE_MEDIA_MAX_FILE_BYTES,
    maxImages: environment.TEMPLATE_MEDIA_MAX_IMAGES,
    signedUrlTtlSeconds: environment.TEMPLATE_MEDIA_SIGNED_URL_TTL_SECONDS,
  } as const;
});

export type TemplateMediaSettings = ReturnType<typeof templateMediaConfig>;
