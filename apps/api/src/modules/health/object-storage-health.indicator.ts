import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  createObjectStorageClient,
  type ObjectStorageSettings,
  validateObjectStorageCredentials,
} from '@api/modules/flight-logs/storage/s3-flight-log-object-storage.service';

import { withHealthCheckTimeout } from './health-timeout';

@Injectable()
export class ObjectStorageHealthIndicator {
  public constructor(private readonly config: ConfigService) {}

  public async check(): Promise<Readonly<{ status: 'down' | 'up' }>> {
    try {
      const settings = this.config.getOrThrow<ObjectStorageSettings>('objectStorage');
      const timeoutMs = this.config.getOrThrow<Readonly<{ timeoutMs: number }>>('health').timeoutMs;
      validateObjectStorageCredentials(settings);
      const client = createObjectStorageClient(settings);
      try {
        await withHealthCheckTimeout(
          client.send(new HeadBucketCommand({ Bucket: settings.bucket })),
          timeoutMs,
        );
      } finally {
        client.destroy();
      }
      return { status: 'up' };
    } catch {
      return { status: 'down' };
    }
  }
}
