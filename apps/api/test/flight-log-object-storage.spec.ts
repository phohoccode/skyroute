import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { FlightLogSourceFile } from '@api/modules/flight-logs/entities/flight-log-source-file.entity';
import { FlightLogSourceFileStorageStatus } from '@api/modules/flight-logs/entities/flight-log.enums';
import {
  FLIGHT_LOG_STORAGE_ADAPTER_VERSION,
  FlightLogStorageError,
  type FlightLogObjectStorage,
  type PutOriginalInput,
  type StoredOriginal,
} from '@api/modules/flight-logs/storage/flight-log-object-storage';
import { FlightLogSourceFileStorageService } from '@api/modules/flight-logs/storage/flight-log-source-file-storage.service';
import {
  buildFlightLogOriginalObjectKey,
  S3FlightLogObjectStorage,
} from '@api/modules/flight-logs/storage/s3-flight-log-object-storage.service';

type StorageSettings = {
  accessKey: string;
  bucket: string;
  endpoint: string;
  forcePathStyle: boolean;
  region: string;
  secretKey: string;
};

const settings: StorageSettings = {
  accessKey: 'm11-test-access',
  bucket: 'm11-test-bucket',
  endpoint: 'http://127.0.0.1:9000',
  forcePathStyle: true,
  region: 'us-east-1',
  secretKey: 'm11-test-secret',
};
const input: PutOriginalInput = {
  content: Buffer.from('timestamp,latitude\n2030-01-01T00:00:00Z,10.1\n'),
  contentType: 'text/csv',
  filename: '../../pilot@example.test\\secret.csv',
  flightLogId: '22',
  ownerId: '11',
  schemaVersion: 'flight-log-csv-mvp-v1',
};
const checksum = createHash('sha256').update(input.content).digest('hex');

function config(overrides: Partial<StorageSettings> = {}): ConfigService {
  return new ConfigService({ objectStorage: { ...settings, ...overrides } });
}

function mockS3Send(): Mock<(command: unknown) => Promise<unknown>> {
  return vi.spyOn(S3Client.prototype, 'send') as unknown as Mock<
    (command: unknown) => Promise<unknown>
  >;
}

function stored(objectKey = 'flight-logs/11/22/original/object.csv'): StoredOriginal {
  return Object.freeze({
    adapterVersion: FLIGHT_LOG_STORAGE_ADAPTER_VERSION,
    bucket: settings.bucket,
    checksum,
    checksumAlgorithm: 'sha256',
    objectKey,
    sizeBytes: input.content.byteLength,
    storedAt: new Date('2030-01-01T00:00:00.000Z'),
  });
}

async function streamBytes(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream as AsyncIterable<unknown>) {
    if (typeof chunk === 'string' || chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
    else throw new Error('Expected a byte stream');
  }
  return Buffer.concat(chunks);
}

class MemoryFlightLogObjectStorage implements FlightLogObjectStorage {
  private readonly objects = new Map<string, Buffer>();
  public async putOriginal(value: PutOriginalInput): Promise<StoredOriginal> {
    const result = stored(buildFlightLogOriginalObjectKey(value.ownerId, value.flightLogId));
    this.objects.set(result.objectKey, Buffer.from(value.content));
    return Promise.resolve(result);
  }
  public async headOriginal(objectKey: string) {
    const value = this.objects.get(objectKey);
    if (value === undefined) throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UNAVAILABLE');
    return Promise.resolve(Object.freeze({ checksum, sizeBytes: value.byteLength }));
  }
  public async getOriginalStream(objectKey: string): Promise<Readable> {
    const value = this.objects.get(objectKey);
    if (value === undefined) throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UNAVAILABLE');
    return Promise.resolve(Readable.from(value));
  }
  public async deleteUncommittedOriginal(objectKey: string): Promise<void> {
    this.objects.delete(objectKey);
    return Promise.resolve();
  }
  public copyToTrusted(objectKey: string): Promise<string> {
    return this.copy(objectKey, objectKey.replace(/^quarantine\//, 'trusted/'));
  }
  public copyToRejected(objectKey: string): Promise<string> {
    return this.copy(objectKey, objectKey.replace(/^quarantine\//, 'rejected/'));
  }
  private copy(source: string, destination: string): Promise<string> {
    const value = this.objects.get(source);
    if (value === undefined) throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_UNAVAILABLE');
    this.objects.set(destination, Buffer.from(value));
    return Promise.resolve(destination);
  }
}

afterEach(() => vi.restoreAllMocks());

describe('FlightLogObjectStorage contract', () => {
  it('returns an immutable reference and supports head, streaming read, and idempotent cleanup', async () => {
    const storage = new MemoryFlightLogObjectStorage();
    const result = await storage.putOriginal(input);

    expect(Object.isFrozen(result)).toBe(true);
    expect(result).toMatchObject({
      adapterVersion: FLIGHT_LOG_STORAGE_ADAPTER_VERSION,
      checksum,
      checksumAlgorithm: 'sha256',
      sizeBytes: input.content.byteLength,
    });
    await expect(storage.headOriginal(result.objectKey)).resolves.toMatchObject({
      checksum,
      sizeBytes: input.content.byteLength,
    });
    expect(await streamBytes(await storage.getOriginalStream(result.objectKey))).toEqual(
      Buffer.from(input.content),
    );
    await storage.deleteUncommittedOriginal(result.objectKey);
    await storage.deleteUncommittedOriginal(result.objectKey);
    await expect(storage.headOriginal(result.objectKey)).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_UNAVAILABLE',
    });
  });
});

describe('S3FlightLogObjectStorage', () => {
  it('uses private server-generated keys and verifies every upload with HeadObject', async () => {
    const send = mockS3Send();
    send
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ ContentLength: input.content.byteLength, Metadata: { checksum } })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ ContentLength: input.content.byteLength, Metadata: { checksum } });
    const storage = new S3FlightLogObjectStorage(config());

    const first = await storage.putOriginal(input);
    const second = await storage.putOriginal(input);
    const put = send.mock.calls[0]?.[0];

    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(send.mock.calls[1]?.[0]).toBeInstanceOf(HeadObjectCommand);
    if (!(put instanceof PutObjectCommand)) throw new Error('Expected PutObjectCommand');
    expect(put.input).toMatchObject({
      Body: input.content,
      Bucket: settings.bucket,
      ContentLength: input.content.byteLength,
      ContentType: 'text/csv',
      Metadata: {
        checksum,
        'checksum-algorithm': 'sha256',
        'schema-version': input.schemaVersion,
      },
    });
    expect(put.input).not.toHaveProperty('ACL');
    expect(first.objectKey).toMatch(/^quarantine\/11\/22\/[0-9a-f-]+\/flight-log\.csv$/);
    expect(first.objectKey).not.toMatch(/\.\.|\\|pilot@|access|secret/);
    expect(second.objectKey).not.toBe(first.objectKey);
    expect(Object.isFrozen(first)).toBe(true);
  });

  it('maps upload, head, read, and cleanup failures to safe typed errors', async () => {
    const send = mockS3Send();
    const raw = new Error(
      `endpoint=http://access:${settings.secretKey}@localhost raw=${input.content.toString()}`,
    );
    const storage = new S3FlightLogObjectStorage(config());

    send.mockRejectedValueOnce(raw);
    await expect(storage.putOriginal(input)).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_UPLOAD_FAILED',
      message: 'Flight Log file upload failed.',
    });
    send.mockRejectedValueOnce(raw);
    await expect(storage.headOriginal('safe-key')).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_UNAVAILABLE',
      message: 'Flight Log storage is unavailable.',
    });
    send.mockRejectedValueOnce(raw);
    await expect(storage.getOriginalStream('safe-key')).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_UNAVAILABLE',
    });
    send.mockRejectedValueOnce(raw);
    await expect(storage.deleteUncommittedOriginal('safe-key')).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_CLEANUP_FAILED',
    });

    for (const result of await Promise.allSettled([
      storage.putOriginal(input),
      storage.headOriginal('safe-key'),
    ])) {
      if (result.status === 'rejected')
        expect(String(result.reason)).not.toMatch(/m11-test-secret|timestamp,latitude|access:/);
    }
  });

  it('cleans up integrity mismatches and exposes typed stream and delete commands', async () => {
    const send = mockS3Send();
    send
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ ContentLength: input.content.byteLength + 1 })
      .mockResolvedValueOnce({});
    const storage = new S3FlightLogObjectStorage(config());

    await expect(storage.putOriginal(input)).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_INTEGRITY_FAILED',
    });
    expect(send.mock.calls[2]?.[0]).toBeInstanceOf(DeleteObjectCommand);

    send.mockResolvedValueOnce({ Body: Readable.from(input.content) });
    expect(await streamBytes(await storage.getOriginalStream('read-key'))).toEqual(
      Buffer.from(input.content),
    );
    expect(send.mock.calls[3]?.[0]).toBeInstanceOf(GetObjectCommand);

    send.mockResolvedValueOnce({});
    await storage.deleteUncommittedOriginal('delete-key');
    expect(send.mock.calls[4]?.[0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('maps SDK body stream failures without exposing the raw stream error', async () => {
    const send = mockS3Send();
    const body = new Readable({ read() {} });
    send.mockResolvedValueOnce({ Body: body });
    const stream = await new S3FlightLogObjectStorage(config()).getOriginalStream('read-key');
    const consumed = streamBytes(stream);

    body.destroy(new Error(`secret=${settings.secretKey}`));

    await expect(consumed).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_UNAVAILABLE',
      message: 'Flight Log storage is unavailable.',
    });
  });

  it('rejects missing credentials and unsafe endpoints without leaking configuration', async () => {
    for (const invalid of [
      { bucket: '' },
      { region: '' },
      { endpoint: 'ftp://localhost' },
      { endpoint: 'http://user:password@localhost:9000' },
    ]) {
      expect(() => new S3FlightLogObjectStorage(config(invalid))).toThrowError(
        expect.objectContaining({ code: 'FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID' }),
      );
    }
    for (const invalid of [{ accessKey: '' }, { secretKey: '' }]) {
      const storage = new S3FlightLogObjectStorage(config(invalid));
      await expect(storage.putOriginal(input)).rejects.toMatchObject({
        code: 'FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID',
      });
    }
  });
});

describe('FlightLogSourceFileStorageService', () => {
  function fixture(options: Readonly<{ cleanupFails?: boolean; persistFails?: boolean }> = {}) {
    const object = stored();
    const storage = {
      copyToRejected: vi.fn(),
      copyToTrusted: vi.fn(),
      deleteUncommittedOriginal: options.cleanupFails
        ? vi.fn().mockRejectedValue(new Error('secret=do-not-log'))
        : vi.fn().mockResolvedValue(undefined),
      getOriginalStream: vi.fn(),
      headOriginal: vi.fn(),
      putOriginal: vi.fn().mockResolvedValue(object),
    } satisfies FlightLogObjectStorage;
    const entity = Object.assign(new FlightLogSourceFile(), { id: '1' });
    const repository = {
      create: (value: Partial<FlightLogSourceFile>) =>
        Object.assign(new FlightLogSourceFile(), value),
      save: options.persistFails
        ? vi.fn().mockRejectedValue(new Error('database rejected metadata'))
        : vi.fn().mockResolvedValue(entity),
    } as unknown as Repository<FlightLogSourceFile>;
    const manager = { getRepository: () => repository } as unknown as EntityManager;
    const dataSource = {
      transaction: <T>(callback: (value: EntityManager) => Promise<T>) => callback(manager),
    } as unknown as DataSource;
    const loggerError = vi.fn();
    const logger = { error: loggerError } as unknown as StructuredLoggerService;
    return {
      logger,
      loggerError,
      service: new FlightLogSourceFileStorageService(storage, dataSource, logger),
      storage,
    };
  }

  it('persists uploaded metadata as STORED without advancing validation state', async () => {
    const { service, storage } = fixture();
    const result = await service.storeOriginal(input);

    expect(result.id).toBe('1');
    expect(storage.deleteUncommittedOriginal).not.toHaveBeenCalled();
    expect(storage.putOriginal).toHaveBeenCalledWith(input);
  });

  it('deletes the uploaded object when metadata persistence fails', async () => {
    const { service, storage } = fixture({ persistFails: true });

    await expect(service.storeOriginal(input)).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_METADATA_FAILED',
    });
    expect(storage.deleteUncommittedOriginal).toHaveBeenCalledWith(stored().objectKey);
  });

  it('reports cleanup failure safely without returning success', async () => {
    const { loggerError, service } = fixture({ cleanupFails: true, persistFails: true });

    await expect(service.storeOriginal(input)).rejects.toMatchObject({
      code: 'FLIGHT_LOG_STORAGE_CLEANUP_FAILED',
    });
    expect(loggerError).toHaveBeenCalledWith(
      'Flight Log source-file cleanup failed',
      expect.objectContaining({ flightLogId: input.flightLogId, ownerId: input.ownerId }),
    );
  });
});

describe('Flight Log source-file status policy', () => {
  it('keeps M11.3 storage completion distinct from validation and parsing states', () => {
    expect(FlightLogSourceFileStorageStatus.STORED).toBe('STORED');
    expect(Object.values(FlightLogSourceFileStorageStatus)).not.toContain('QUEUED');
    expect(Object.values(FlightLogSourceFileStorageStatus)).not.toContain('PARSED');
    expect(Object.values(FlightLogSourceFileStorageStatus)).not.toContain('CONFIRMED');
  });
});
