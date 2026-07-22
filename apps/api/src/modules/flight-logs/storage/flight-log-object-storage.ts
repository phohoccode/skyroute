import type { Readable } from 'node:stream';

export const FLIGHT_LOG_OBJECT_STORAGE = Symbol('FLIGHT_LOG_OBJECT_STORAGE');
export const FLIGHT_LOG_STORAGE_ADAPTER_VERSION = 's3-flight-log-storage-v1';

export type FlightLogStorageErrorCode =
  | 'FLIGHT_LOG_STORAGE_CLEANUP_FAILED'
  | 'FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID'
  | 'FLIGHT_LOG_STORAGE_INTEGRITY_FAILED'
  | 'FLIGHT_LOG_STORAGE_METADATA_FAILED'
  | 'FLIGHT_LOG_STORAGE_UNAVAILABLE'
  | 'FLIGHT_LOG_STORAGE_UPLOAD_FAILED';

const storageErrorMessages: Readonly<Record<FlightLogStorageErrorCode, string>> = {
  FLIGHT_LOG_STORAGE_CLEANUP_FAILED: 'Flight Log storage cleanup failed.',
  FLIGHT_LOG_STORAGE_CONFIGURATION_INVALID: 'Flight Log storage configuration is invalid.',
  FLIGHT_LOG_STORAGE_INTEGRITY_FAILED: 'Flight Log file integrity verification failed.',
  FLIGHT_LOG_STORAGE_METADATA_FAILED: 'Flight Log file metadata could not be saved.',
  FLIGHT_LOG_STORAGE_UNAVAILABLE: 'Flight Log storage is unavailable.',
  FLIGHT_LOG_STORAGE_UPLOAD_FAILED: 'Flight Log file upload failed.',
};

export class FlightLogStorageError extends Error {
  public readonly code: FlightLogStorageErrorCode;

  public constructor(code: FlightLogStorageErrorCode, options?: ErrorOptions) {
    super(storageErrorMessages[code], options);
    this.name = 'FlightLogStorageError';
    this.code = code;
  }
}
export type PutOriginalInput = Readonly<{
  content: Uint8Array;
  contentType: string;
  filename: string;
  flightLogId: string;
  ownerId: string;
  schemaVersion: string;
}>;
export type StoredOriginal = Readonly<{
  adapterVersion: typeof FLIGHT_LOG_STORAGE_ADAPTER_VERSION;
  bucket: string;
  checksum: string;
  checksumAlgorithm: 'sha256';
  objectKey: string;
  sizeBytes: number;
  storedAt: Date;
}>;
export interface FlightLogObjectStorage {
  putOriginal(input: PutOriginalInput): Promise<StoredOriginal>;
  headOriginal(
    objectKey: string,
  ): Promise<Readonly<{ checksum: string | null; sizeBytes: number }>>;
  getOriginalStream(objectKey: string): Promise<Readable>;
  deleteUncommittedOriginal(objectKey: string): Promise<void>;
  copyToTrusted(
    quarantineObjectKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ): Promise<string>;
  copyToRejected(
    quarantineObjectKey: string,
    expected: Readonly<{ checksum: string; sizeBytes: number }>,
  ): Promise<string>;
}
