import { Injectable } from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import type { AnalysisRequestDto } from '@api/modules/analyses/dto/analysis-request.dto';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { AnalysisQueueUnavailableException } from './analysis.exceptions';
import { AnalysisLifecycleService } from './analysis-lifecycle.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisSnapshotService } from './analysis-snapshot.service';
import { AnalysisEventsService } from './analysis-events.service';

function getDatabaseErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('driverError' in error)) return undefined;

  const driverError = error.driverError;
  if (typeof driverError !== 'object' || driverError === null || !('code' in driverError)) {
    return undefined;
  }

  return typeof driverError.code === 'string' ? driverError.code : undefined;
}

@Injectable()
export class AnalysisSubmissionService {
  public constructor(
    private readonly snapshots: AnalysisSnapshotService,
    private readonly queue: AnalysisQueueService,
    private readonly lifecycle: AnalysisLifecycleService,
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
    private readonly events: AnalysisEventsService,
  ) {}

  public async submit(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
    input: AnalysisRequestDto,
  ): Promise<FlightAnalysis> {
    const prepared = await this.snapshots.prepareSubmission(
      principal,
      flightPlanId,
      input.expectedRouteVersion,
    );
    if (!prepared.created) return prepared.analysis;

    try {
      await this.queue.enqueue(
        prepared.analysis,
        principal.userId,
        this.correlationContext.getCorrelationId() ?? null,
      );
      this.logEnqueued(prepared.analysis);
      await this.events.publishCurrent(prepared.analysis.id);
      return prepared.analysis;
    } catch (error: unknown) {
      try {
        await this.lifecycle.fail(prepared.analysis.id, {
          code: 'ANALYSIS_ENQUEUE_FAILED',
          message: 'Analysis could not be queued. Try again later.',
          retryable: true,
        });
      } catch (compensationError: unknown) {
        this.logger.error(
          'Analysis enqueue compensation failed',
          undefined,
          {
            analysisId: prepared.analysis.id,
            ...(getDatabaseErrorCode(compensationError) === undefined
              ? {}
              : { databaseErrorCode: getDatabaseErrorCode(compensationError) }),
            errorType:
              compensationError instanceof Error
                ? compensationError.name
                : typeof compensationError,
            flightPlanId: prepared.analysis.flightPlanId,
          },
          AnalysisSubmissionService.name,
        );
      }

      if (error instanceof AnalysisQueueUnavailableException) throw error;
      throw new AnalysisQueueUnavailableException();
    }
  }

  public async retry(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<FlightAnalysis> {
    const prepared = await this.snapshots.prepareRetry(principal, analysisId);
    if (!prepared.created) return prepared.analysis;
    try {
      await this.queue.enqueue(
        prepared.analysis,
        principal.userId,
        this.correlationContext.getCorrelationId() ?? null,
      );
      this.logEnqueued(prepared.analysis);
      await this.events.publishCurrent(prepared.analysis.id);
      return prepared.analysis;
    } catch (error: unknown) {
      await this.lifecycle.fail(prepared.analysis.id, {
        code: 'ANALYSIS_ENQUEUE_FAILED',
        message: 'Analysis could not be queued. Try again later.',
        retryable: true,
      });
      if (error instanceof AnalysisQueueUnavailableException) throw error;
      throw new AnalysisQueueUnavailableException();
    }
  }

  public async refreshWeather(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<FlightAnalysis> {
    const prepared = await this.snapshots.prepareWeatherRefresh(principal, analysisId);
    if (!prepared.created) return prepared.analysis;
    try {
      await this.queue.enqueue(
        prepared.analysis,
        principal.userId,
        this.correlationContext.getCorrelationId() ?? null,
        { bypassWeatherCache: true },
      );
      this.logEnqueued(prepared.analysis);
      await this.events.publishCurrent(prepared.analysis.id);
      return prepared.analysis;
    } catch (error: unknown) {
      await this.lifecycle.fail(prepared.analysis.id, {
        code: 'ANALYSIS_ENQUEUE_FAILED',
        message: 'Analysis could not be queued. Try again later.',
        retryable: true,
      });
      if (error instanceof AnalysisQueueUnavailableException) throw error;
      throw new AnalysisQueueUnavailableException();
    }
  }

  private logEnqueued(analysis: FlightAnalysis): void {
    this.logger.log(
      'Analysis job enqueue confirmed',
      {
        analysisId: analysis.id,
        flightPlanId: analysis.flightPlanId,
        jobId: analysis.jobId,
      },
      AnalysisSubmissionService.name,
    );
  }
}
