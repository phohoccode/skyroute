import 'reflect-metadata';

import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { FlightLogsController } from '@api/modules/flight-logs/flight-logs.controller';
import { flightLogCsvConfig } from '@api/config/flight-log-csv.config';
import { FLIGHT_LOG_CSV_SCHEMA_VERSION } from '@api/modules/flight-logs/flight-log-csv.contract';
import { FlightLogCsvUploadService } from '@api/modules/flight-logs/flight-log-csv-upload.service';
import { FlightLogProcessingQueueService } from '@api/modules/flight-logs/flight-log-processing-queue.service';
import { FlightLogsService } from '@api/modules/flight-logs/flight-logs.service';
import { UserRole } from '@api/modules/users/entities/user.enums';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';
import { SecurityRateLimitStore } from '@api/common/rate-limit/security-rate-limit.store';
import { securityRateLimitConfig } from '@api/config/security-rate-limit.config';

describe('Flight Log CSV route ordering (E2E)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const getById = vi.fn().mockResolvedValue({ id: '42', title: 'Existing Flight Log' });

  beforeAll(async () => {
    @Module({
      controllers: [FlightLogsController],
      providers: [
        { provide: FlightLogsService, useValue: { getById } },
        { provide: FlightLogCsvUploadService, useValue: { upload: vi.fn() } },
        { provide: FlightLogProcessingQueueService, useValue: { enqueueUploadedLog: vi.fn() } },
        { provide: flightLogCsvConfig.KEY, useValue: { maxFileBytes: 1_048_576 } },
        { provide: SecurityRateLimitGuard, useValue: { canActivate: () => true } },
        { provide: SecurityRateLimitStore, useValue: { consume: vi.fn() } },
        { provide: securityRateLimitConfig.KEY, useValue: { keyPrefix: 'test', policies: {} } },
      ],
    })
    class RouteFixtureModule {}

    app = await NestFactory.create(RouteFixtureModule, { abortOnError: false, logger: false });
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
    if (address === null) throw new Error('Expected route fixture address');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => app?.close());

  it('resolves template and schema as static public routes before :id', async () => {
    const [template, schema] = await Promise.all([
      fetch(`${baseUrl}/flight-logs/csv-template`),
      fetch(`${baseUrl}/flight-logs/csv-schema`),
    ]);

    expect(template.status).toBe(200);
    expect(await template.text()).toContain('timestamp');
    expect(schema.status).toBe(200);
    const schemaText = await schema.text();
    expect(schemaText).toContain(FLIGHT_LOG_CSV_SCHEMA_VERSION);
    expect(schemaText).toContain('timestamp');
    expect(schemaText).toContain('latitude');
    expect(getById).not.toHaveBeenCalled();
  });

  it('keeps the parameterized read route available', async () => {
    const response = await fetch(`${baseUrl}/flight-logs/42`);

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toContain('"id":"42"');
    expect(getById).toHaveBeenCalledWith(
      { role: UserRole.USER, sessionId: 'fixture', userId: '11' },
      '42',
    );
  });
});
