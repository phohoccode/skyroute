import { describe, expect, it, vi } from 'vitest';

import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { FlightLogQualityStatus } from '@api/modules/flight-logs/entities/flight-log.enums';
import {
  FlightLogPlanNotFoundException,
  FlightLogUploadFilenameInvalidException,
  FlightLogUploadPersistenceFailedException,
} from '@api/modules/flight-logs/flight-log.exceptions';
import { FlightLogCsvUploadService } from '@api/modules/flight-logs/flight-log-csv-upload.service';
import type { FlightLogSourceFileStorageService } from '@api/modules/flight-logs/storage/flight-log-source-file-storage.service';
import type { StoredOriginal } from '@api/modules/flight-logs/storage/flight-log-object-storage';
import { UserRole } from '@api/modules/users/entities/user.enums';

const validCsv = [
  'timestamp,latitude,longitude,altitude_m,battery_percent',
  '2026-07-21T11:00:00Z,10.7769,106.7009,20,90',
  '2026-07-21T11:01:00Z,10.7770,106.7010,22,89',
].join('\n');
const stored: StoredOriginal = {
  adapterVersion: 's3-flight-log-storage-v1',
  bucket: 'test-flight-logs',
  checksum: 'a'.repeat(64),
  checksumAlgorithm: 'sha256',
  objectKey: 'flight-logs/1/100/source.csv',
  sizeBytes: Buffer.byteLength(validCsv),
  storedAt: new Date('2026-07-21T11:02:00.000Z'),
};

function createFixture(options: Readonly<{ plan: FlightPlan | null; persistFails?: boolean }>) {
  const save = vi.fn((entity: unknown) => ({
    ...(entity as object),
    createdAt: new Date('2026-07-21T11:02:00.000Z'),
    id: '100',
  }));
  const create = vi.fn((entity: unknown) => entity);
  const planBuilder = {
    andWhere: vi.fn(),
    createQueryBuilder: vi.fn(),
    getOne: vi.fn().mockResolvedValue(options.plan),
    where: vi.fn(),
  };
  planBuilder.where.mockReturnValue(planBuilder);
  planBuilder.andWhere.mockReturnValue(planBuilder);
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === FlightPlan) {
        return { createQueryBuilder: vi.fn(() => planBuilder) };
      }
      if (entity === FlightLog) return { create, save };
      return { createQueryBuilder: vi.fn(() => planBuilder) };
    }),
  };
  const dataSource = {
    manager,
    transaction: vi.fn((callback: (transactionManager: typeof manager) => Promise<unknown>) =>
      callback(manager),
    ),
  };
  const sourceFiles = {
    cleanup: vi.fn().mockResolvedValue(undefined),
    persistOriginal: options.persistFails
      ? vi.fn().mockRejectedValue(new Error('database persistence failed'))
      : vi.fn().mockResolvedValue({
          id: 'source-1',
          checksumAlgorithm: 'sha256',
          fileSizeBytes: String(stored.sizeBytes),
          scanStatus: 'QUARANTINED',
          sourceFileSha256: stored.checksum,
          contentType: 'text/csv',
          quarantineObjectKey: stored.objectKey,
          sanitizedFilename: 'source.csv',
        }),
    putOriginal: vi.fn().mockResolvedValue(stored),
  };
  const service = new FlightLogCsvUploadService(
    { getOrThrow: vi.fn(() => ({ maxFileBytes: 1_048_576 })) } as never,
    dataSource as never,
    sourceFiles as unknown as FlightLogSourceFileStorageService,
    { record: vi.fn().mockResolvedValue({}) },
    { getCorrelationId: vi.fn(() => 'correlation-1') } as never,
  );
  return { dataSource, save, service, sourceFiles };
}

function uploadFile(overrides: Partial<Readonly<{ mimetype: string; originalname: string }>> = {}) {
  return {
    buffer: Buffer.from(validCsv),
    fieldname: 'file',
    mimetype: overrides.mimetype ?? 'text/csv',
    originalname: overrides.originalname ?? 'source.csv',
    size: Buffer.byteLength(validCsv),
  };
}

const fields = {
  flightPlanId: '1',
  schemaVersion: 'flight-log-csv-mvp-v1',
};
const principal = { role: UserRole.USER, sessionId: 'session-1', userId: '1' };
const plan = { id: '1', readyAnalysisId: null } as FlightPlan;

describe('FlightLogCsvUploadService', () => {
  it('validates multipart fields and filenames before querying or writing storage', async () => {
    const fixture = createFixture({ plan });

    await expect(
      fixture.service.upload(principal, { ...fields, ignored: 'value' }, uploadFile()),
    ).rejects.toThrow('CSV validation failed');
    await expect(
      fixture.service.upload(principal, fields, uploadFile({ originalname: '../source.csv' })),
    ).rejects.toBeInstanceOf(FlightLogUploadFilenameInvalidException);

    expect(fixture.dataSource.manager.getRepository).not.toHaveBeenCalled();
    expect(fixture.sourceFiles.putOriginal).not.toHaveBeenCalled();
  });

  it('checks owner-scoped plan availability before object storage and never leaks a foreign plan', async () => {
    const fixture = createFixture({ plan: null });

    await expect(fixture.service.upload(principal, fields, uploadFile())).rejects.toBeInstanceOf(
      FlightLogPlanNotFoundException,
    );
    expect(fixture.sourceFiles.putOriginal).not.toHaveBeenCalled();
  });

  it('persists only a quarantined, incomplete CSV upload after basic checks and ownership checks', async () => {
    const fixture = createFixture({ plan });

    const response = await fixture.service.upload(principal, fields, uploadFile());

    expect(response).toMatchObject({
      flightLogId: '100',
      qualityStatus: FlightLogQualityStatus.INCOMPLETE,
      scan: { status: 'QUARANTINED' },
      sourceType: 'CSV_UPLOAD',
    });
    expect(fixture.sourceFiles.putOriginal).toHaveBeenCalledOnce();
    expect(fixture.sourceFiles.persistOriginal).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ flightLogId: '100', ownerId: '1' }),
      stored,
      'QUARANTINED',
    );
    expect(fixture.save).toHaveBeenCalledWith(
      expect.objectContaining({
        actualDistanceMeters: null,
        qualityStatus: FlightLogQualityStatus.INCOMPLETE,
        sourceType: 'CSV_UPLOAD',
      }),
    );
  });

  it('compensates by deleting an uploaded object if metadata persistence fails', async () => {
    const fixture = createFixture({ persistFails: true, plan });

    await expect(fixture.service.upload(principal, fields, uploadFile())).rejects.toBeInstanceOf(
      FlightLogUploadPersistenceFailedException,
    );
    expect(fixture.sourceFiles.cleanup).toHaveBeenCalledWith(
      expect.objectContaining({ flightLogId: '100' }),
      stored,
      expect.any(Error),
    );
  });
});
