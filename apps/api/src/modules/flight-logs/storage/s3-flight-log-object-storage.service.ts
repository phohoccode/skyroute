import { createHash, randomUUID } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  CopyObjectCommand,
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

export type ObjectStorageSettings = Readonly<{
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
  return `quarantine/${ownerId}/${flightLogId}/${objectId}/flight-log.csv`;
}

export function buildFlightLogTrustedObjectKey(quarantineObjectKey: string): string {
  return quarantineObjectKey.replace(/^quarantine\//, 'trusted/');
}

export function buildFlightLogRejectedObjectKey(quarantineObjectKey: string): string {
  return quarantineObjectKey.replace(/^quarantine\//, 'rejected/');
}

export function validateObjectStorageSettings(value: ObjectStorageSettings): void {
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

export function validateObjectStorageCredentials(value: ObjectStorageSettings): void {
  if (value.accessKey.trim().length === 0 || value.secretKey.trim().length === 0)
    throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID');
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

@Injectable()
export class S3FlightLogObjectStorage implements FlightLogObjectStorage {
  private readonly bucket: string;
  private readonly client: S3Client;
  private readonly settings: ObjectStorageSettings;
  public constructor(config: ConfigService) {
    const storage = config.getOrThrow<ObjectStorageSettings>('objectStorage');
    validateObjectStorageSettings(storage);
    this.settings = storage;
    this.bucket = storage.bucket;
    this.client = createObjectStorageClient(storage);
  }
  public async putOriginal(input: PutOriginalInput): Promise<StoredOriginal> {
    validateObjectStorageCredentials(this.settings);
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
    validateObjectStorageCredentials(this.settings);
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
    validateObjectStorageCredentials(this.settings);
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
    validateObjectStorageCredentials(this.settings);
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey }));
    } catch (error) {
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CLEANUP_FAILED', { cause: error });
    }
  }
  public copyToTrusted(
    quarantineObjectKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ): Promise<string> {
    return this.copyAndVerify(
      quarantineObjectKey,
      buildFlightLogTrustedObjectKey(quarantineObjectKey),
      expected,
    );
  }
  public copyToRejected(
    quarantineObjectKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ): Promise<string> {
    return this.copyAndVerify(
      quarantineObjectKey,
      buildFlightLogRejectedObjectKey(quarantineObjectKey),
      expected,
    );
  }
  private async copyAndVerify(
    sourceKey: string,
    destinationKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ): Promise<string> {
    validateObjectStorageCredentials(this.settings);
    if (!sourceKey.startsWith('quarantine/'))
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          CopySource: `/${encodeURIComponent(this.bucket)}/${sourceKey
            .split('/')
            .map((segment) => encodeURIComponent(segment))
            .join('/')}`,
          Key: destinationKey,
        }),
      );
      const head = await this.headOriginal(destinationKey);
      if (
        head.sizeBytes !== expected.sizeBytes ||
        (head.checksum !== null && head.checksum !== expected.checksum)
      )
        throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
      const copiedHash = await this.hashObject(destinationKey, expected.sizeBytes);
      if (copiedHash !== expected.checksum) {
        await this.deleteUncommittedOriginal(destinationKey);
        throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
      }
      return destinationKey;
    } catch (error) {
      if (error instanceof FlightLogStorageError) throw error;
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UPLOAD_FAILED', { cause: error });
    }
  }

  private async hashObject(objectKey: string, expectedSizeBytes: number): Promise<string> {
    const hash = createHash('sha256');
    let sizeBytes = 0;
    for await (const chunk of await this.getOriginalStream(objectKey)) {
      if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array)) {
        throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
      }
      const bytes = Buffer.from(chunk);
      sizeBytes += bytes.byteLength;
      if (sizeBytes > expectedSizeBytes) {
        throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
      }
      hash.update(bytes);
    }
    if (sizeBytes !== expectedSizeBytes) {
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_INTEGRITY_FAILED');
    }
    return hash.digest('hex');
  }
}
