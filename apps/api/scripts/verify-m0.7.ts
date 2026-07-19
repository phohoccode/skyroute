import {
  BadRequestException,
  Controller,
  Get,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import assert from 'node:assert/strict';
import 'reflect-metadata';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { CorrelationIdMiddleware } from '../src/common/http/correlation-id.middleware';
import { ObservabilityModule } from '../src/common/observability.module';
import { StructuredLoggerService } from '../src/common/logging/structured-logger.service';

type ErrorBody = Readonly<{
  success: false;
  error: Readonly<{
    code: string;
    message: string;
    details: readonly string[];
    correlationId: string;
  }>;
  path: string;
}>;

@Controller('__m0.7-verification')
class VerificationController {
  public constructor(private readonly correlationContext: CorrelationContextService) {}

  @Get('success')
  public success(): Readonly<{ correlationId: string | undefined; success: true }> {
    return {
      correlationId: this.correlationContext.getCorrelationId(),
      success: true,
    };
  }

  @Get('validation')
  public validation(): never {
    throw new BadRequestException({
      error: 'Bad Request',
      message: ['name must be a string', 'password=validation-secret'],
      statusCode: 400,
    });
  }

  @Get('unexpected')
  public unexpected(): never {
    throw new Error('password=server-secret token=server-token');
  }
}

@Module({
  imports: [ObservabilityModule],
  controllers: [VerificationController],
})
class VerificationModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationIdMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}

async function readError(response: Response): Promise<ErrorBody> {
  return (await response.json()) as ErrorBody;
}

async function verify(): Promise<void> {
  const app = await NestFactory.create(VerificationModule, { bufferLogs: true });
  const logger = app.get(StructuredLoggerService);

  app.useLogger(logger);
  app.flushLogs();

  try {
    await app.listen(0, '127.0.0.1');

    const baseUrl = await app.getUrl();

    const missingResponse = await fetch(`${baseUrl}/missing`);
    const generatedId = missingResponse.headers.get('x-correlation-id');
    const missingBody = await readError(missingResponse);

    assert.equal(missingResponse.status, 404);
    assert.match(generatedId ?? '', /^[0-9a-f-]{36}$/i);
    assert.equal(missingBody.error.code, 'NOT_FOUND');
    assert.equal(missingBody.error.correlationId, generatedId);

    const validId = 'verification-valid_123';
    const successResponse = await fetch(`${baseUrl}/__m0.7-verification/success`, {
      headers: {
        authorization: 'Bearer authorization-secret',
        cookie: 'session=cookie-secret',
        'x-correlation-id': validId,
      },
    });
    const successBody = (await successResponse.json()) as Readonly<{
      correlationId: string;
      success: true;
    }>;

    assert.equal(successResponse.status, 200);
    assert.equal(successResponse.headers.get('x-correlation-id'), validId);
    assert.equal(successBody.correlationId, validId);

    const invalidResponse = await fetch(`${baseUrl}/missing-invalid`, {
      headers: { 'x-correlation-id': 'x'.repeat(129) },
    });
    const replacementId = invalidResponse.headers.get('x-correlation-id');

    assert.equal(invalidResponse.status, 404);
    assert.match(replacementId ?? '', /^[0-9a-f-]{36}$/i);
    assert.notEqual(replacementId, 'x'.repeat(129));

    const validationResponse = await fetch(`${baseUrl}/__m0.7-verification/validation`);
    const validationBody = await readError(validationResponse);

    assert.equal(validationResponse.status, 400);
    assert.equal(validationBody.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(validationBody.error.details, [
      'name must be a string',
      'password=[REDACTED]',
    ]);

    const unexpectedResponse = await fetch(`${baseUrl}/__m0.7-verification/unexpected`);
    const unexpectedBody = await readError(unexpectedResponse);

    assert.equal(unexpectedResponse.status, 500);
    assert.equal(unexpectedBody.error.code, 'INTERNAL_SERVER_ERROR');
    assert.equal(unexpectedBody.error.message, 'An unexpected error occurred');
    assert.equal(JSON.stringify(unexpectedBody).includes('server-secret'), false);
    assert.equal(JSON.stringify(unexpectedBody).includes('stack'), false);

    process.stdout.write(
      `${JSON.stringify({ message: 'M0.7 runtime verification passed', success: true })}\n`,
    );
  } finally {
    await app.close();
  }
}

void verify().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
