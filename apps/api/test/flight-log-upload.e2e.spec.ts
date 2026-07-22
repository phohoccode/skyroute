import 'reflect-metadata';

import { Module, type INestApplication } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ObservabilityModule } from '@api/common/observability.module';
import { flightLogCsvConfig } from '@api/config/flight-log-csv.config';
import { FlightLogsController } from '@api/modules/flight-logs/flight-logs.controller';
import { FlightLogCsvUploadService } from '@api/modules/flight-logs/flight-log-csv-upload.service';
import { FlightLogScanQueueService } from '@api/modules/flight-logs/security/flight-log-scan-queue.service';
import { FlightLogsService } from '@api/modules/flight-logs/flight-logs.service';
import { UserRole } from '@api/modules/users/entities/user.enums';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';
import { SecurityRateLimitStore } from '@api/common/rate-limit/security-rate-limit.store';
import { securityRateLimitConfig } from '@api/config/security-rate-limit.config';

const upload = vi.fn();

function multipart(csv: string, filename = 'flight.csv', fileField = 'file'): FormData {
  const form = new FormData();
  form.set('flightPlanId', '1');
  form.set('schemaVersion', 'flight-log-csv-mvp-v1');
  form.set(fileField, new Blob([csv], { type: 'text/csv' }), filename);
  return form;
}

describe('Flight Log CSV upload boundary (E2E)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    @Module({
      imports: [
        MulterModule.register({ limits: { fileSize: 32, files: 1, parts: 6 } }),
        ObservabilityModule,
      ],
      controllers: [FlightLogsController],
      providers: [
        { provide: FlightLogsService, useValue: {} },
        { provide: FlightLogCsvUploadService, useValue: { upload } },
        { provide: FlightLogScanQueueService, useValue: { enqueue: vi.fn() } },
        { provide: flightLogCsvConfig.KEY, useValue: { maxFileBytes: 32 } },
        { provide: SecurityRateLimitGuard, useValue: { canActivate: () => true } },
        {
          provide: SecurityRateLimitStore,
          useValue: { consume: vi.fn().mockResolvedValue({ count: 1, retryAfterMs: 60_000 }) },
        },
        {
          provide: securityRateLimitConfig.KEY,
          useValue: {
            keyPrefix: 'test',
            policies: {
              FLIGHT_LOG_UPLOAD: {
                errorCode: 'UPLOAD_RATE_LIMITED',
                limit: 100,
                ttlMs: 60_000,
              },
            },
          },
        },
      ],
    })
    class UploadFixtureModule {}

    app = await NestFactory.create(UploadFixtureModule, { abortOnError: false, logger: false });
    app.use(
      (
        request: { principal?: Readonly<{ role: UserRole; sessionId: string; userId: string }> },
        _response: unknown,
        next: () => void,
      ) => {
        request.principal = { role: UserRole.USER, sessionId: 'fixture', userId: '11' };
        next();
      },
    );
    await app.listen(0, '127.0.0.1');
    const address = (app.getHttpServer() as { address(): AddressInfo | null }).address();
    if (address === null) throw new Error('Expected upload fixture address');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => app?.close());

  it('accepts exactly the configured file field and forwards only its parsed multipart values', async () => {
    upload.mockResolvedValueOnce({
      flightLogId: '100',
      sourceFileId: '200',
      sourceType: 'CSV_UPLOAD',
    });
    const response = await fetch(`${baseUrl}/flight-logs/upload`, {
      body: multipart('a,b\n1,2'),
      method: 'POST',
    });

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ flightLogId: '100' });
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({ userId: '11' }),
      expect.objectContaining({ flightPlanId: '1', schemaVersion: 'flight-log-csv-mvp-v1' }),
      expect.objectContaining({ fieldname: 'file', originalname: 'flight.csv' }),
    );
  });

  it('returns the standard error envelope and a correlation id when multipart size exceeds the boundary limit', async () => {
    const response = await fetch(`${baseUrl}/flight-logs/upload`, {
      body: multipart('x'.repeat(33)),
      method: 'POST',
    });

    expect(response.status).toBe(413);
    expect(response.headers.get('x-correlation-id')).toBeTruthy();
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'FLIGHT_LOG_UPLOAD_TOO_LARGE', message: 'The CSV file is too large' },
      success: false,
    });
  });

  it('rejects an unexpected file field through the standard validation envelope', async () => {
    const response = await fetch(`${baseUrl}/flight-logs/upload`, {
      body: multipart('a,b\n1,2', 'flight.csv', 'unexpected'),
      method: 'POST',
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Multipart request is invalid' },
      success: false,
    });
  });

  it('rejects a second file part with the upload-specific error envelope', async () => {
    const form = multipart('a,b\n1,2');
    form.append('file', new Blob(['c,d\n3,4'], { type: 'text/csv' }), 'second.csv');
    const response = await fetch(`${baseUrl}/flight-logs/upload`, { body: form, method: 'POST' });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'FLIGHT_LOG_UPLOAD_MULTIPLE_FILES', message: 'Upload exactly one CSV file' },
      success: false,
    });
  });
});
