import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import {
  ANALYSIS_EXECUTION_CAPABILITIES_VERSION,
  type AnalysisExecutionCapabilities,
} from '@api/modules/analyses/analysis-snapshot.contract';
import {
  AnalysisProgressStage,
  FlightAnalysisStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlanStateTransitionService } from '@api/modules/flight-plans/flight-plan-state-transition.service';

import { AnalysisStateConflictException } from './analysis.exceptions';
import { AnalysisEventsService } from './analysis-events.service';

const stageRank: Readonly<Record<AnalysisProgressStage, number>> = {
  [AnalysisProgressStage.QUEUED]: 0,
  [AnalysisProgressStage.SNAPSHOT_VALIDATION]: 1,
  [AnalysisProgressStage.ROUTE_PREPARATION]: 2,
  [AnalysisProgressStage.RESTRICTED_ZONE_ANALYSIS]: 3,
  [AnalysisProgressStage.WEATHER_DATA_COLLECTION]: 4,
  [AnalysisProgressStage.WEATHER_EVALUATION]: 5,
  [AnalysisProgressStage.TERRAIN_DATA_COLLECTION]: 6,
  [AnalysisProgressStage.TERRAIN_EVALUATION]: 7,
  [AnalysisProgressStage.BATTERY_ESTIMATION]: 8,
  [AnalysisProgressStage.HARD_RULE_EVALUATION]: 9,
  [AnalysisProgressStage.SAFETY_SCORING]: 10,
  [AnalysisProgressStage.SEGMENT_PROCESSING]: 11,
  [AnalysisProgressStage.FINALIZING]: 12,
  [AnalysisProgressStage.COMPLETED]: 13,
  [AnalysisProgressStage.FAILED]: 13,
};

export const ANALYSIS_FOUNDATION_CAPABILITIES: AnalysisExecutionCapabilities = {
  batteryPrediction: 'AVAILABLE',
  restrictedZones: 'AVAILABLE',
  routeCalculation: 'AVAILABLE',
  safetyEvaluation: 'AVAILABLE',
  terrain: 'AVAILABLE',
  version: ANALYSIS_EXECUTION_CAPABILITIES_VERSION,
  weather: 'AVAILABLE',
};

export type AnalysisStartResult = Readonly<{
  analysis: FlightAnalysis;
  shouldProcess: boolean;
}>;

@Injectable()
export class AnalysisLifecycleService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly transitions: FlightPlanStateTransitionService,
    private readonly events: AnalysisEventsService,
  ) {}

  public async markRunning(analysisId: string): Promise<AnalysisStartResult> {
    const result = await this.dataSource.transaction(async (manager) => {
      const analysis = await this.loadForUpdate(manager, analysisId);
      if (
        analysis.status === FlightAnalysisStatus.COMPLETED ||
        analysis.status === FlightAnalysisStatus.FAILED
      ) {
        return { analysis, shouldProcess: false };
      }
      if (
        analysis.status !== FlightAnalysisStatus.QUEUED &&
        analysis.status !== FlightAnalysisStatus.RUNNING
      ) {
        throw new AnalysisStateConflictException();
      }

      if (analysis.status === FlightAnalysisStatus.QUEUED) {
        analysis.status = FlightAnalysisStatus.RUNNING;
        analysis.startedAt = new Date();
      }
      analysis.attemptCount += 1;
      this.advanceInMemory(analysis, AnalysisProgressStage.SNAPSHOT_VALIDATION, 10);
      analysis.lifecycleVersion += 1;
      await manager.getRepository(FlightAnalysis).save(analysis);

      return { analysis, shouldProcess: true };
    });
    if (result.shouldProcess) await this.events.publishCurrent(analysisId);
    return result;
  }

  public async advance(
    analysisId: string,
    stage: Exclude<
      AnalysisProgressStage,
      AnalysisProgressStage.COMPLETED | AnalysisProgressStage.FAILED
    >,
    progressPercent: number,
  ): Promise<void> {
    let changed = false;
    await this.dataSource.transaction(async (manager) => {
      const analysis = await this.loadForUpdate(manager, analysisId);
      if (analysis.status !== FlightAnalysisStatus.RUNNING) return;
      const before = analysis.lifecycleVersion;
      this.advanceInMemory(analysis, stage, progressPercent);
      if (analysis.lifecycleVersion === before) analysis.lifecycleVersion += 1;
      await manager.getRepository(FlightAnalysis).save(analysis);
      changed = true;
    });
    if (changed) await this.events.publishCurrent(analysisId);
  }

  public async complete(analysisId: string): Promise<void> {
    let changed = false;
    await this.dataSource.transaction(async (manager) => {
      const analysis = await this.loadForUpdate(manager, analysisId);
      if (analysis.status === FlightAnalysisStatus.COMPLETED) return;
      if (analysis.status !== FlightAnalysisStatus.RUNNING) {
        if (analysis.status === FlightAnalysisStatus.FAILED) return;
        throw new AnalysisStateConflictException();
      }

      analysis.status = FlightAnalysisStatus.COMPLETED;
      analysis.completedAt = new Date();
      analysis.failedAt = null;
      analysis.failureCode = null;
      analysis.failureMessage = null;
      analysis.failedStage = null;
      analysis.failureRetryable = null;
      analysis.executionCapabilities = ANALYSIS_FOUNDATION_CAPABILITIES;
      analysis.progressPercent = 100;
      analysis.progressStage = AnalysisProgressStage.COMPLETED;
      analysis.lifecycleVersion += 1;
      await manager.getRepository(FlightAnalysis).save(analysis);
      await this.transitionPlanAfterCompletion(manager, analysis);
      changed = true;
    });
    if (changed) await this.events.publishCurrent(analysisId);
  }

  public async fail(
    analysisId: string,
    failure: Readonly<{ code: string; message: string; retryable: boolean }>,
  ): Promise<void> {
    let changed = false;
    await this.dataSource.transaction(async (manager) => {
      const analysis = await this.loadForUpdate(manager, analysisId);
      if (
        analysis.status === FlightAnalysisStatus.COMPLETED ||
        analysis.status === FlightAnalysisStatus.FAILED
      ) {
        return;
      }
      if (
        analysis.status !== FlightAnalysisStatus.QUEUED &&
        analysis.status !== FlightAnalysisStatus.RUNNING
      ) {
        throw new AnalysisStateConflictException();
      }

      analysis.failedStage = analysis.progressStage;
      analysis.status = FlightAnalysisStatus.FAILED;
      analysis.failedAt = new Date();
      analysis.failureCode = failure.code;
      analysis.failureMessage = failure.message;
      analysis.failureRetryable = failure.retryable;
      analysis.progressStage = AnalysisProgressStage.FAILED;
      analysis.lifecycleVersion += 1;
      await manager.getRepository(FlightAnalysis).save(analysis);
      await this.transitionPlanAfterFailure(manager, analysis);
      changed = true;
    });
    if (changed) await this.events.publishCurrent(analysisId);
  }

  private advanceInMemory(
    analysis: FlightAnalysis,
    stage: AnalysisProgressStage,
    progressPercent: number,
  ): void {
    if (!Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100) {
      throw new AnalysisStateConflictException();
    }
    if (progressPercent < analysis.progressPercent) return;
    if (stageRank[stage] < stageRank[analysis.progressStage]) return;

    analysis.progressPercent = progressPercent;
    analysis.progressStage = stage;
  }

  private async loadForUpdate(manager: EntityManager, analysisId: string): Promise<FlightAnalysis> {
    const analysis = await manager
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .where('analysis.id = :analysisId', { analysisId })
      .setLock('pessimistic_write')
      .getOne();

    if (analysis === null) throw new AnalysisStateConflictException();

    return analysis;
  }

  private async transitionPlanAfterCompletion(
    manager: EntityManager,
    analysis: FlightAnalysis,
  ): Promise<void> {
    const flightPlan = await this.loadPlanForUpdate(manager, analysis.flightPlanId);
    if (
      flightPlan.status !== FlightPlanStatus.ANALYZING ||
      flightPlan.routeVersion !== analysis.routeVersion
    ) {
      return;
    }

    flightPlan.status = this.transitions.transition(flightPlan.status, FlightPlanStatus.ANALYZED, {
      analysisOutcome: 'SUCCEEDED',
    });
    await manager.getRepository(FlightPlan).save(flightPlan);
  }

  private async transitionPlanAfterFailure(
    manager: EntityManager,
    analysis: FlightAnalysis,
  ): Promise<void> {
    const flightPlan = await this.loadPlanForUpdate(manager, analysis.flightPlanId);
    if (
      flightPlan.status !== FlightPlanStatus.ANALYZING ||
      flightPlan.routeVersion !== analysis.routeVersion
    ) {
      return;
    }

    flightPlan.status = this.transitions.transition(
      flightPlan.status,
      FlightPlanStatus.ANALYSIS_FAILED,
      { analysisOutcome: 'FAILED' },
    );
    await manager.getRepository(FlightPlan).save(flightPlan);
  }

  private async loadPlanForUpdate(
    manager: EntityManager,
    flightPlanId: string,
  ): Promise<FlightPlan> {
    const flightPlan = await manager
      .getRepository(FlightPlan)
      .createQueryBuilder('flightPlan')
      .where('flightPlan.id = :flightPlanId', { flightPlanId })
      .setLock('pessimistic_write')
      .getOne();

    if (flightPlan === null) throw new AnalysisStateConflictException();

    return flightPlan;
  }
}
