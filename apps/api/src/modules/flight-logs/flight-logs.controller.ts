import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { Public } from '@api/common/auth/public.decorator';
import { flightLogCsvConfig } from '@api/config/flight-log-csv.config';
import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';

import {
  createFlightLogSchema,
  flightLogIdSchema,
  type CreateFlightLogDto,
  type FlightLogId,
  type ListFlightLogsDto,
  listFlightLogsSchema,
  markFlightLogInvalidSchema,
  type MarkFlightLogInvalidDto,
  type UpdateFlightLogDto,
  updateFlightLogSchema,
} from './dto/flight-log.dto';
import {
  FlightLogsService,
  type FlightLogDetailResponse,
  type FlightLogResponse,
} from './flight-logs.service';
import {
  FLIGHT_LOG_CSV_REQUIRED_HEADERS,
  FLIGHT_LOG_CSV_SCHEMA_VERSION,
  FLIGHT_LOG_CSV_TEMPLATE,
} from './flight-log-csv.contract';
import {
  FlightLogCsvUploadService,
  type FlightLogCsvUploadResponse,
} from './flight-log-csv-upload.service';
import { FlightLogProcessingQueueService } from './flight-log-processing-queue.service';

type UploadedCsvFile = Readonly<{
  buffer: Buffer;
  fieldname: string;
  mimetype: string;
  originalname: string;
  size: number;
}>;

@Controller('flight-logs')
export class FlightLogsController {
  public constructor(
    private readonly flightLogs: FlightLogsService,
    private readonly csvUploads: FlightLogCsvUploadService,
    private readonly processingQueue: FlightLogProcessingQueueService,
    @Inject(flightLogCsvConfig.KEY)
    private readonly csvConfig: ConfigType<typeof flightLogCsvConfig>,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  public create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createFlightLogSchema)) input: CreateFlightLogDto,
  ): Promise<FlightLogResponse> {
    return this.flightLogs.create(principal, input);
  }

  @Post('upload')
  @SecurityRateLimit('FLIGHT_LOG_UPLOAD')
  @UseGuards(SecurityRateLimitGuard)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'))
  public upload(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() fields: Readonly<Record<string, unknown>>,
    @UploadedFile() file: UploadedCsvFile | undefined,
  ): Promise<FlightLogCsvUploadResponse> {
    return this.csvUploads.upload(principal, fields, file).then(async (response) => {
      await this.processingQueue.enqueueUploadedLog(response.flightLogId);
      return response;
    });
  }

  @Public()
  @Get('csv-template')
  public csvTemplate(): string {
    return FLIGHT_LOG_CSV_TEMPLATE;
  }

  @Public()
  @Get('csv-schema')
  public csvSchema(): Readonly<{
    maxFileBytes: number;
    requiredHeaders: readonly string[];
    version: string;
  }> {
    return {
      maxFileBytes: this.csvConfig.maxFileBytes,
      requiredHeaders: FLIGHT_LOG_CSV_REQUIRED_HEADERS,
      version: FLIGHT_LOG_CSV_SCHEMA_VERSION,
    };
  }

  @Get()
  public list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listFlightLogsSchema)) input: ListFlightLogsDto,
  ): Promise<
    Readonly<{ items: readonly FlightLogResponse[]; page: number; pageSize: number; total: number }>
  > {
    return this.flightLogs.list(principal, input);
  }

  @Get(':id')
  public getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param(new ZodValidationPipe(flightLogIdSchema)) parameter: Readonly<{ id: FlightLogId }>,
  ): Promise<FlightLogDetailResponse> {
    return this.flightLogs.getById(principal, parameter.id);
  }

  @Patch(':id')
  public update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param(new ZodValidationPipe(flightLogIdSchema)) parameter: Readonly<{ id: FlightLogId }>,
    @Body(new ZodValidationPipe(updateFlightLogSchema)) input: UpdateFlightLogDto,
  ): Promise<FlightLogResponse> {
    return this.flightLogs.update(principal, parameter.id, input);
  }

  @Post(':id/confirm')
  public confirm(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param(new ZodValidationPipe(flightLogIdSchema)) parameter: Readonly<{ id: FlightLogId }>,
  ): Promise<FlightLogResponse> {
    return this.flightLogs.confirm(principal, parameter.id);
  }

  @Post(':id/mark-invalid')
  public markInvalid(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param(new ZodValidationPipe(flightLogIdSchema)) parameter: Readonly<{ id: FlightLogId }>,
    @Body(new ZodValidationPipe(markFlightLogInvalidSchema)) input: MarkFlightLogInvalidDto,
  ): Promise<FlightLogResponse> {
    return this.flightLogs.markInvalid(principal, parameter.id, input);
  }
}
