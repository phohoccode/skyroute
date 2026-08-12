import { S3Client } from '@aws-sdk/client-s3';

export type ObjectStorageSettings = Readonly<{
  accessKey: string;
  bucket: string;
  endpoint: string;
  forcePathStyle: boolean;
  region: string;
  secretKey: string;
}>;

export class ObjectStorageConfigurationError extends Error {
  public constructor() {
    super('Object storage configuration is invalid.');
    this.name = 'ObjectStorageConfigurationError';
  }
}

export function validateObjectStorageSettings(value: ObjectStorageSettings): void {
  let endpoint: URL;
  try {
    endpoint = new URL(value.endpoint);
  } catch {
    throw new ObjectStorageConfigurationError();
  }
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username.length > 0 ||
    endpoint.password.length > 0 ||
    value.bucket.trim().length === 0 ||
    value.region.trim().length === 0
  ) {
    throw new ObjectStorageConfigurationError();
  }
}

export function validateObjectStorageCredentials(value: ObjectStorageSettings): void {
  if (value.accessKey.trim().length === 0 || value.secretKey.trim().length === 0) {
    throw new ObjectStorageConfigurationError();
  }
}

export function createObjectStorageClient(value: ObjectStorageSettings): S3Client {
  validateObjectStorageSettings(value);
  return new S3Client({
    endpoint: value.endpoint,
    forcePathStyle: value.forcePathStyle,
    region: value.region,
    credentials: { accessKeyId: value.accessKey, secretAccessKey: value.secretKey },
  });
}
