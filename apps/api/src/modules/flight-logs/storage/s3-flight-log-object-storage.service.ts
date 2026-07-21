import { createHash, randomUUID } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Readable as NodeReadable } from 'node:stream';
import {
  FLIGHT_LOG_STORAGE_ADAPTER_VERSION,
  FlightLogStorageError,
  type FlightLogObjectStorage,
  type PutOriginalInput,
  type StoredOriginal,
} from './flight-log-object-storage';

type ObjectStorageSettings = Readonly<{
  accessKey: string;
  bucket: string;
  endpoint: string;
  forcePathStyle: boolean;
  region: string;
  secretKey: string;
}>;

export function buildFlightLogOriginalObjectKey(
  ownerId: string,
  flightLogId: string,
  objectId = randomUUID(),
): string {
  return `flight-logs/${ownerId}/${flightLogId}/original/${objectId}.csv`;
}

function validateSettings(value: ObjectStorageSettings): void {
  let endpoint: URL;
  try {
    endpoint = new URL(value.endpoint);
  } catch {
    throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID');
  }
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username.length > 0 ||
    endpoint.password.length > 0 ||
    value.bucket.trim().length === 0 ||
    value.region.trim().length === 0
  )
    throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID');
}

function validateCredentials(value: ObjectStorageSettings): void {
  if (value.accessKey.trim().length === 0 || value.secretKey.trim().length === 0)
    throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID');
}

@Injectable()
export class S3FlightLogObjectStorage implements FlightLogObjectStorage {
  private readonly bucket: string;
  private readonly client: S3Client;
  private readonly settings: ObjectStorageSettings;
  public constructor(config: ConfigService) {
    const storage = config.getOrThrow<ObjectStorageSettings>('objectStorage');
    validateSettings(storage);
    this.settings = storage;
    this.bucket = storage.bucket;
    this.client = new S3Client({
      endpoint: storage.endpoint,
      forcePathStyle: storage.forcePathStyle,
      region: storage.region,
      credentials: { accessKeyId: storage.accessKey, secretAccessKey: storage.secretKey },
    });
  }
  public async putOriginal(input: PutOriginalInput): Promise<StoredOriginal> {
    validateCredentials(this.settings);
    const checksum = createHash('sha256').update(input.content).digest('hex');
    const objectKey = buildFlightLogOriginalObjectKey(input.ownerId, input.flightLogId);
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
          Body: input.content,
          ContentType: input.contentType,
          ContentLength: input.content.byteLength,
          Metadata: {
            checksum,
            'checksum-algorithm': 'sha256',
            'schema-version': input.schemaVersion,
          },
        }),
      );
    } catch (error) {
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UPLOAD_FAILED', { cause: error });
    }
    const head = await this.headOriginal(objectKey);
    if (
      head.sizeBytes !== input.content.byteLength ||
      (head.checksum !== null && head.checksum !== checksum)
    ) {
      try {
        await this.deleteUncommittedOriginal(objectKey);
      } catch (error) {
        throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CLEANUP_FAILED', { cause: error });
      }
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
    }
    return Object.freeze({
      adapterVersion: FLIGHT_LOG_STORAGE_ADAPTER_VERSION,
      bucket: this.bucket,
      checksum,
      checksumAlgorithm: 'sha256',
      objectKey,
      sizeBytes: input.content.byteLength,
      storedAt: new Date(),
    });
  }
  public async headOriginal(
    objectKey: string,
  ): Promise<Readonly<{ checksum: string | null; sizeBytes: number }>> {
    validateCredentials(this.settings);
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      return Object.freeze({
        checksum: result.Metadata?.checksum ?? null,
        sizeBytes: result.ContentLength ?? 0,
      });
    } catch (error) {
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UNAVAILABLE', { cause: error });
    }
  }
  public async getOriginalStream(objectKey: string): Promise<NodeReadable> {
    validateCredentials(this.settings);
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      const body = result.Body;
      if (!(body instanceof Readable))
        throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
      const output = new PassThrough();
      body.once('error', (error: Error) => {
        output.destroy(
          new FlightLogStorageError('FLIGHT_LOG_STORAGE_UNAVAILABLE', { cause: error }),
        );
      });
      output.once('close', () => {
        if (!body.destroyed) body.destroy();
      });
      body.pipe(output);
      return output;
    } catch (error) {
      if (error instanceof FlightLogStorageError) throw error;
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UNAVAILABLE', { cause: error });
    }
  }
  public async deleteUncommittedOriginal(objectKey: string): Promise<void> {
    validateCredentials(this.settings);
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey }));
    } catch (error) {
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CLEANUP_FAILED', { cause: error });
    }
  }
}
