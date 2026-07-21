import { Inject, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';

import { FlightLogSourceFile } from '../entities/flight-log-source-file.entity';
import { FlightLogSourceFileStorageStatus } from '../entities/flight-log.enums';
import {
  FLIGHT_LOG_OBJECT_STORAGE,
  FlightLogStorageError,
  type FlightLogObjectStorage,
  type PutOriginalInput,
  type StoredOriginal,
} from './flight-log-object-storage';

export type StoreFlightLogOriginalInput = PutOriginalInput;

export function sanitizeFlightLogFilename(filename: string): string {
  const leaf = filename.replaceAll('\\', '/').split('/').at(-1) ?? 'flight-log.csv';
  const sanitized = leaf.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 255);
  return sanitized.length > 0 ? sanitized : 'flight-log.csv';
}

@Injectable()
export class FlightLogSourceFileStorageService {
  public constructor(
    @Inject(FLIGHT_LOG_OBJECT_STORAGE)
    private readonly storage: FlightLogObjectStorage,
    private readonly dataSource: DataSource,
    private readonly logger: StructuredLoggerService,
  ) {}

  public async storeOriginal(input: StoreFlightLogOriginalInput): Promise<FlightLogSourceFile> {
    const stored = await this.putOriginal(input);
    try {
      return await this.dataSource.transaction((manager) =>
        this.persistOriginal(manager, input, stored, FlightLogSourceFileStorageStatus.STORED),
      );
    } catch (persistenceError) {
      await this.cleanup(input, stored, persistenceError);
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_METADATA_FAILED', {
        cause: persistenceError,
      });
    }
  }

  public putOriginal(input: StoreFlightLogOriginalInput): Promise<StoredOriginal> {
    return this.storage.putOriginal(input);
  }

  public persistOriginal(
    manager: EntityManager,
    input: StoreFlightLogOriginalInput,
    stored: StoredOriginal,
    storageStatus: FlightLogSourceFileStorageStatus,
  ): Promise<FlightLogSourceFile> {
    return manager.getRepository(FlightLogSourceFile).save(
      manager.getRepository(FlightLogSourceFile).create({
        checksum: stored.checksum,
        checksumAlgorithm: stored.checksumAlgorithm,
        contentType: input.contentType,
        csvSchemaVersion: input.schemaVersion,
        fileSizeBytes: String(stored.sizeBytes),
        flightLogId: input.flightLogId,
        objectKey: stored.objectKey,
        originalFilename: input.filename,
        ownerId: input.ownerId,
        sanitizedFilename: sanitizeFlightLogFilename(input.filename),
        storageBucket: stored.bucket,
        storageStatus,
        storedAt: stored.storedAt,
      }),
    );
  }

  public async cleanup(
    input: StoreFlightLogOriginalInput,
    stored: StoredOriginal,
    cause: unknown,
  ): Promise<void> {
    try {
      await this.storage.deleteUncommittedOriginal(stored.objectKey);
    } catch (cleanupError) {
      this.logger.error('Flight Log source-file cleanup failed', {
        error: cleanupError,
        flightLogId: input.flightLogId,
        objectKey: stored.objectKey,
        ownerId: input.ownerId,
      });
      throw new FlightLogStorageError('FLIGHT_LOG_STORAGE_CLEANUP_FAILED', {
        cause: cleanupError,
      });
    }
    void cause;
  }
}
