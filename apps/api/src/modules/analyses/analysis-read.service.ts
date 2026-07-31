import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';

import type { AnalysisEventPayload } from '@api/common/analysis-events/analysis-event.contract';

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

@Injectable()
export class AnalysisReadService {
  public constructor(private readonly dataSource: DataSource) {}

  public async getOwned(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<AnalysisDetailResponse> {
    const analysis = await this.loadOwned(principal.userId, analysisId);
    return this.toDetail(analysis);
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
      .where('analysis.id = :analysisId', { analysisId })
      .getOne();
    return analysis === null ? null : this.toEventPayload(analysis);
  }

  public async getLatestOwned(
    principal: AuthenticatedPrincipal,
    flightPlanId: string,
  ): Promise<{
    currentCompleted: AnalysisDetailResponse | null;
    latestAttempt: AnalysisDetailResponse | null;
    latestCompleted: AnalysisDetailResponse | null;
  }> {
    const analyses = await this.repository()
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.flight_plan_id = :flightPlanId', { flightPlanId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .orderBy('analysis.created_at', 'DESC')
      .addOrderBy('analysis.id', 'DESC')
      .getMany();
    if (analyses.length === 0) throw new FlightPlanNotFoundException();
    const latestAttempt = analyses[0] ?? null;
    const completed = analyses.filter(
      (analysis) => analysis.status === FlightAnalysisStatus.COMPLETED,
    );
    const latestCompleted = completed[0] ?? null;
    const currentCompleted =
      completed.find((analysis) => analysis.routeVersion === analysis.flightPlan.routeVersion) ??
      null;
    return {
      currentCompleted: currentCompleted === null ? null : this.toDetail(currentCompleted),
      latestAttempt: latestAttempt === null ? null : this.toDetail(latestAttempt),
      latestCompleted: latestCompleted === null ? null : this.toDetail(latestCompleted),
    };
  }

  private repository() {
    return this.dataSource.getRepository(FlightAnalysis);
  }

  private async loadOwned(ownerId: string, analysisId: string): Promise<FlightAnalysis> {
    const analysis = await this.repository()
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId })
      .getOne();
    if (analysis === null) throw new FlightPlanNotFoundException();
    return analysis;
  }

  private toDetail(analysis: FlightAnalysis): AnalysisDetailResponse {
    const event = this.toEventPayload(analysis);
    return {
      ...event,
      capabilities: analysis.executionCapabilities,
      isCurrent: !event.outdated && analysis.status === FlightAnalysisStatus.COMPLETED,
      isLatestAttempt: true,
      isLatestCompleted: analysis.status === FlightAnalysisStatus.COMPLETED,
      retryOfAnalysisId: analysis.retryOfAnalysisId,
      retryable:
        analysis.status === FlightAnalysisStatus.FAILED &&
        !event.outdated &&
        analysis.failureRetryable === true,
    };
  }

  private toEventPayload(analysis: FlightAnalysis): AnalysisEventPayload {
    const outdated = analysis.routeVersion !== analysis.flightPlan.routeVersion;
    return {
      analysisId: analysis.id,
      completedAt: analysis.completedAt?.toISOString() ?? null,
      createdAt: analysis.createdAt.toISOString(),
      failure:
        analysis.failureCode === null || analysis.failureMessage === null
          ? null
          : {
              code: analysis.failureCode,
              message: analysis.failureMessage,
              retryable: analysis.failureRetryable === true,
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
}
