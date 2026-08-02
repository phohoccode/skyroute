import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  Post,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { SecurityRateLimit } from '@api/common/rate-limit/security-rate-limit.decorator';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';
import {
  flightPlanIdSchema,
  type FlightPlanId,
} from '@api/modules/flight-plans/dto/flight-plan-id.dto';

import { AnalysisSubmissionService } from './analysis-submission.service';
import { AnalysisEventsService } from './analysis-events.service';
import {
  AnalysisReadService,
  type AnalysisDetailResponse,
  type FlightLogAnalysisOptionsResponse,
  type LatestAnalysesResponse,
} from './analysis-read.service';
import {
  RestrictedZoneAnalysisReadService,
  type RestrictedZoneAnalysisResponse,
} from './restricted-zone-analysis-read.service';
import type { PublishedAnalysisEvent } from '@api/common/analysis-events/analysis-event.contract';
import {
  WeatherAnalysisReadService,
  type WeatherAnalysisResponse,
} from '@api/modules/weather/weather-analysis-read.service';
import { analysisRequestSchema, type AnalysisRequestDto } from './dto/analysis-request.dto';
import {
  TerrainAnalysisReadService,
  type TerrainAnalysisResponse,
} from '@api/modules/terrain/terrain-analysis-read.service';
import {
  BatteryAnalysisReadService,
  type BatteryAnalysisResponse,
} from '@api/modules/battery-estimation/battery-analysis-read.service';
import {
  toAnalysisSubmissionResponse,
  type AnalysisSubmissionResponse,
} from './dto/analysis.response';

@Controller('flight-plans')
export class AnalysisController {
  public constructor(
    private readonly submissions: AnalysisSubmissionService,
    private readonly reads: AnalysisReadService,
  ) {}

  @Get(':id/analyses/options')
  public flightLogOptions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<FlightLogAnalysisOptionsResponse> {
    return this.reads.getFlightLogOptionsOwned(principal, id);
  }

  @Get(':id/analyses/latest')
  public latest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<LatestAnalysesResponse> {
    return this.reads.getLatestOwned(principal, id);
  }

  @Post(':id/analyses')
  @SecurityRateLimit('ANALYSIS_CREATE')
  @UseGuards(SecurityRateLimitGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  public async submit(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
    @Body(new ZodValidationPipe(analysisRequestSchema)) input: AnalysisRequestDto,
  ): Promise<AnalysisSubmissionResponse> {
    return toAnalysisSubmissionResponse(await this.submissions.submit(principal, id, input));
  }
}

@Controller('analyses')
export class AnalysisReadController {
  public constructor(
    private readonly submissions: AnalysisSubmissionService,
    private readonly reads: AnalysisReadService,
    private readonly restrictedZones: RestrictedZoneAnalysisReadService,
    private readonly weather: WeatherAnalysisReadService,
    private readonly terrain: TerrainAnalysisReadService,
    private readonly battery: BatteryAnalysisReadService,
    private readonly events: AnalysisEventsService,
  ) {}

  @Get(':id')
  public get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<AnalysisDetailResponse> {
    return this.reads.getOwned(principal, id);
  }

  @Get(':id/restricted-zones')
  public restrictedZonesForAnalysis(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<RestrictedZoneAnalysisResponse> {
    return this.restrictedZones.getOwned(principal, id);
  }

  @Get(':id/weather')
  public weatherForAnalysis(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<WeatherAnalysisResponse> {
    return this.weather.getOwned(principal, id);
  }

  @Get(':id/terrain')
  public terrainForAnalysis(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<TerrainAnalysisResponse> {
    return this.terrain.getOwned(principal, id);
  }

  @Get(':id/battery')
  public batteryForAnalysis(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<BatteryAnalysisResponse> {
    return this.battery.getOwned(principal, id);
  }

  @Post(':id/weather/refresh')
  @SecurityRateLimit('ANALYSIS_AUXILIARY')
  @UseGuards(SecurityRateLimitGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  public async refreshWeather(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<AnalysisSubmissionResponse> {
    return toAnalysisSubmissionResponse(await this.submissions.refreshWeather(principal, id));
  }

  @Post(':id/retry')
  @SecurityRateLimit('ANALYSIS_RETRY')
  @UseGuards(SecurityRateLimitGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  public async retry(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Promise<AnalysisSubmissionResponse> {
    return toAnalysisSubmissionResponse(await this.submissions.retry(principal, id));
  }

  @Sse(':id/events')
  @SecurityRateLimit('ANALYSIS_AUXILIARY')
  @UseGuards(SecurityRateLimitGuard)
  public stream(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ZodValidationPipe(flightPlanIdSchema)) id: FlightPlanId,
  ): Observable<MessageEvent> {
    return this.events.stream(principal, id).pipe(
      map((event: PublishedAnalysisEvent) => ({
        data: event.payload,
        id: String(event.payload.lifecycleVersion),
        type: event.type,
      })),
    );
  }
}
