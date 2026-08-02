import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import type { AnalysisEventPayload } from '@api/common/analysis-events/analysis-event.contract';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import {
  createPredictionReferenceSnapshot,
  hasComparablePrediction,
} from '@api/modules/flight-logs/flight-log-prediction-reference';
import { classifyWeatherCoverageFailure } from '@api/modules/weather/weather-analysis-failure';

import { WeatherSampleStatus } from './entities/analysis-weather-snapshot.entity';
import { FlightAnalysisStatus } from './entities/analysis.enums';
import { FlightAnalysis } from './entities/flight-analysis.entity';

export type AnalysisDetailResponse = AnalysisEventPayload &
  Readonly<{
    capabilities: FlightAnalysis['executionCapabilities'];
    isCurrent: boolean;
    isLatestAttempt: boolean;
    isLatestCompleted: boolean;
    retryOfAnalysisId: string | null;
    retryable: boolean;
  }>;

export type LatestAnalysesResponse = Readonly<{
  currentCompleted: AnalysisDetailResponse | null;
  latestAttempt: AnalysisDetailResponse | null;
  latestCompleted: AnalysisDetailResponse | null;
}>;

export type FlightLogAnalysisOptionReason =
  'ANALYSIS_NOT_COMPLETED' | 'ANALYSIS_ROUTE_VERSION_MISMATCH' | 'MISSING_PREDICTED_DATA';

export type FlightLogAnalysisOptionsResponse = Readonly<{
  flightPlan: Readonly<{ id: string; name: string; routeVersion: number }>;
  items: readonly Readonly<{
    analysisId: string;
    completedAt: string | null;
    createdAt: string;
    predictedMetricsAvailable: boolean;
    reasonCodes: readonly FlightLogAnalysisOptionReason[];
    recommended: boolean;
    routeVersion: number;
    selectable: boolean;
    status: FlightAnalysisStatus;
  }>[];
}>;

type LatestAnalyses = Readonly<{
  currentCompleted: FlightAnalysis | null;
  latestAttempt: FlightAnalysis | null;
  latestCompleted: FlightAnalysis | null;
}>;

@Injectable()
export class AnalysisReadService {
  public constructor(private readonly dataSource: DataSource) {}

  public async getOwned(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<AnalysisDetailResponse> {
    const analysis = await this.loadOwned(principal.userId, analysisId);
    const latest = this.classifyLatest(
      await this.loadAnalysesForPlan(principal.userId, analysis.flightPlanId),
    );
    return this.toDetail(analysis, latest);
  }

  public async getOwnedForStream(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<AnalysisEventPayload> {
    return this.toEventPayload(await this.loadOwned(principal.userId, analysisId));
  }

  public async getForPublication(analysisId: string): Promise<AnalysisEventPayload | null> {
    const analysis = await this.repository()
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .leftJoinAndSelect('analysis.weatherSnapshots', 'weatherSnapshots')
      .where('analysis.id = :analysisId', { analysisId })
      .getOne();
    return analysis === null ? null : this.toEventPayload(analysis);
  }

  public async getLatestOwned(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
  ): Promise<LatestAnalysesResponse> {
    const plan = await this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .where('flightPlan.id = :flightPlanId', { flightPlanId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .getOne();
    if (plan === null) throw new FlightPlanNotFoundException();

    const latest = this.classifyLatest(
      await this.loadAnalysesForPlan(principal.userId, flightPlanId),
    );
    return {
      currentCompleted:
        latest.currentCompleted === null ? null : this.toDetail(latest.currentCompleted, latest),
      latestAttempt:
        latest.latestAttempt === null ? null : this.toDetail(latest.latestAttempt, latest),
      latestCompleted:
        latest.latestCompleted === null ? null : this.toDetail(latest.latestCompleted, latest),
    };
  }

  public async getFlightLogOptionsOwned(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
  ): Promise<FlightLogAnalysisOptionsResponse> {
    const plan = await this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .where('flightPlan.id = :flightPlanId', { flightPlanId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('flightPlan.archived_at IS NULL')
      .getOne();
    if (plan === null) throw new FlightPlanNotFoundException();

    const items = (await this.loadAnalysesForPlan(principal.userId, flightPlanId)).map(
      (analysis) => {
        const snapshot = createPredictionReferenceSnapshot(
          analysis,
          analysis.batteryEstimate ?? null,
        );
        const reasonCodes: FlightLogAnalysisOptionReason[] = [];
        if (analysis.status !== FlightAnalysisStatus.COMPLETED)
          reasonCodes.push('ANALYSIS_NOT_COMPLETED');
        if (analysis.routeVersion !== plan.routeVersion)
          reasonCodes.push('ANALYSIS_ROUTE_VERSION_MISMATCH');
        if (!hasComparablePrediction(snapshot)) reasonCodes.push('MISSING_PREDICTED_DATA');
        const selectable = reasonCodes.length === 0;
        return {
          analysisId: analysis.id,
          completedAt: analysis.completedAt?.toISOString() ?? null,
          createdAt: analysis.createdAt.toISOString(),
          predictedMetricsAvailable: hasComparablePrediction(snapshot),
          reasonCodes,
          recommended: selectable && plan.readyAnalysisId === analysis.id,
          routeVersion: analysis.routeVersion,
          selectable,
          status: analysis.status,
        };
      },
    );
    items.sort((left, right) => {
      if (left.recommended !== right.recommended) return left.recommended ? -1 : 1;
      if (left.selectable !== right.selectable) return left.selectable ? -1 : 1;
      return right.createdAt.localeCompare(left.createdAt);
    });
    return {
      flightPlan: { id: plan.id, name: plan.name, routeVersion: plan.routeVersion },
      items,
    };
  }

  private loadAnalysesForPlan(ownerId: string, flightPlanId: string): Promise<FlightAnalysis[]> {
    return this.repository()
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .leftJoinAndSelect('analysis.batteryEstimate', 'batteryEstimate')
      .leftJoinAndSelect('analysis.weatherSnapshots', 'weatherSnapshots')
      .where('analysis.flight_plan_id = :flightPlanId', { flightPlanId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId })
      .orderBy('analysis.created_at', 'DESC')
      .addOrderBy('analysis.id', 'DESC')
      .getMany();
  }

  private classifyLatest(analyses: readonly FlightAnalysis[]): LatestAnalyses {
    const latestAttempt = analyses[0] ?? null;
    const completed = analyses.filter(
      (analysis) => analysis.status === FlightAnalysisStatus.COMPLETED,
    );
    const latestCompleted = completed[0] ?? null;
    const currentCompleted =
      completed.find((analysis) => analysis.routeVersion === analysis.flightPlan.routeVersion) ??
      null;
    return { currentCompleted, latestAttempt, latestCompleted };
  }

  private repository() {
    return this.dataSource.getRepository(FlightAnalysis);
  }

  private async loadOwned(ownerId: string, analysisId: string): Promise<FlightAnalysis> {
    const analysis = await this.repository()
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .leftJoinAndSelect('analysis.weatherSnapshots', 'weatherSnapshots')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId })
      .getOne();
    if (analysis === null) throw new FlightPlanNotFoundException();
    return analysis;
  }

  private toDetail(analysis: FlightAnalysis, latest: LatestAnalyses): AnalysisDetailResponse {
    const event = this.toEventPayload(analysis);
    return {
      ...event,
      capabilities: analysis.executionCapabilities,
      isCurrent: !event.outdated && analysis.status === FlightAnalysisStatus.COMPLETED,
      isLatestAttempt: latest.latestAttempt?.id === analysis.id,
      isLatestCompleted: latest.latestCompleted?.id === analysis.id,
      retryOfAnalysisId: analysis.retryOfAnalysisId,
      retryable:
        analysis.status === FlightAnalysisStatus.FAILED &&
        !event.outdated &&
        event.failure?.retryable === true,
    };
  }

  private toEventPayload(analysis: FlightAnalysis): AnalysisEventPayload {
    const outdated = analysis.routeVersion !== analysis.flightPlan.routeVersion;
    const failure = this.normalizedFailure(analysis);
    return {
      analysisId: analysis.id,
      completedAt: analysis.completedAt?.toISOString() ?? null,
      createdAt: analysis.createdAt.toISOString(),
      failure:
        failure === null || analysis.failureMessage === null
          ? null
          : {
              code: failure.code,
              message: analysis.failureMessage,
              retryable: failure.retryable,
              stage: analysis.failedStage ?? analysis.progressStage,
            },
      flightPlanId: analysis.flightPlanId,
      inputHashPrefix: analysis.inputHash.slice(0, 12),
      lifecycleVersion: analysis.lifecycleVersion,
      outdated,
      progressPercent: analysis.progressPercent,
      progressStage: analysis.progressStage,
      routeVersion: analysis.routeVersion,
      status: analysis.status,
      updatedAt: analysis.updatedAt.toISOString(),
    };
  }

  private normalizedFailure(
    analysis: FlightAnalysis,
  ): Readonly<{ code: string; retryable: boolean }> | null {
    if (analysis.failureCode === null) return null;
    if (analysis.failureCode !== 'WEATHER_MINIMUM_COVERAGE_NOT_MET') {
      return { code: analysis.failureCode, retryable: analysis.failureRetryable === true };
    }

    const failedSamples = (analysis.weatherSnapshots ?? []).filter(
      (sample) =>
        sample.status === WeatherSampleStatus.FAILED ||
        sample.status === WeatherSampleStatus.MISSING_FIELDS ||
        sample.status === WeatherSampleStatus.UNSUPPORTED,
    );
    if (failedSamples.length === 0) {
      return { code: analysis.failureCode, retryable: analysis.failureRetryable === true };
    }
    return classifyWeatherCoverageFailure(failedSamples.map((sample) => sample.failureCode));
  }
}
