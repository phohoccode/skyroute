import { Injectable } from '@nestjs/common';

import { FlightPlanStatus } from './entities/flight-plan.enums';
import { FlightPlanTransitionException } from './flight-plan-transition.exception';

export type FlightPlanTransitionContext = Readonly<{
  analysisOutcome?: 'SUCCEEDED' | 'FAILED';
  analysisRequested?: boolean;
  hasBlockingFindings?: boolean;
  requiredDataCurrent?: boolean;
}>;

const validStatuses = new Set<string>(Object.values(FlightPlanStatus));

const allowedTargets: Readonly<Record<FlightPlanStatus, readonly FlightPlanStatus[]>> = {
  [FlightPlanStatus.DRAFT]: [FlightPlanStatus.ANALYZING, FlightPlanStatus.CANCELLED],
  [FlightPlanStatus.ANALYZING]: [
    FlightPlanStatus.DRAFT,
    FlightPlanStatus.ANALYZED,
    FlightPlanStatus.ANALYSIS_FAILED,
  ],
  [FlightPlanStatus.ANALYZED]: [
    FlightPlanStatus.DRAFT,
    FlightPlanStatus.READY,
    FlightPlanStatus.CANCELLED,
  ],
  [FlightPlanStatus.ANALYSIS_FAILED]: [FlightPlanStatus.DRAFT, FlightPlanStatus.CANCELLED],
  [FlightPlanStatus.READY]: [
    FlightPlanStatus.DRAFT,
    FlightPlanStatus.COMPLETED,
    FlightPlanStatus.CANCELLED,
  ],
  [FlightPlanStatus.COMPLETED]: [],
  [FlightPlanStatus.CANCELLED]: [],
};

function isFlightPlanStatus(value: unknown): value is FlightPlanStatus {
  return typeof value === 'string' && validStatuses.has(value);
}

function hasRequiredContext(
  current: FlightPlanStatus,
  target: FlightPlanStatus,
  context: FlightPlanTransitionContext,
): boolean {
  if (target === FlightPlanStatus.ANALYZING) {
    return context.analysisRequested === true;
  }

  if (current === FlightPlanStatus.ANALYZING && target === FlightPlanStatus.ANALYZED) {
    return context.analysisOutcome === 'SUCCEEDED';
  }

  if (current === FlightPlanStatus.ANALYZING && target === FlightPlanStatus.ANALYSIS_FAILED) {
    return context.analysisOutcome === 'FAILED';
  }

  if (target === FlightPlanStatus.READY) {
    return context.hasBlockingFindings === false && context.requiredDataCurrent === true;
  }

  return true;
}

@Injectable()
export class FlightPlanStateTransitionService {
  public canTransition(
    current: FlightPlanStatus,
    target: FlightPlanStatus,
    context: FlightPlanTransitionContext = {},
  ): boolean {
    if (!isFlightPlanStatus(current) || !isFlightPlanStatus(target) || current === target) {
      return false;
    }

    return allowedTargets[current].includes(target) && hasRequiredContext(current, target, context);
  }

  public transition(
    current: FlightPlanStatus,
    target: FlightPlanStatus,
    context: FlightPlanTransitionContext = {},
  ): FlightPlanStatus {
    if (!this.canTransition(current, target, context)) {
      throw new FlightPlanTransitionException();
    }

    return target;
  }

  public canArchive(status: FlightPlanStatus): boolean {
    return isFlightPlanStatus(status) && status !== FlightPlanStatus.ANALYZING;
  }

  public assertCanArchive(status: FlightPlanStatus): void {
    if (!this.canArchive(status)) {
      throw new FlightPlanTransitionException();
    }
  }

  public resetAfterAnalysisInputChange(status: FlightPlanStatus): FlightPlanStatus {
    if (status === FlightPlanStatus.DRAFT) {
      return FlightPlanStatus.DRAFT;
    }

    return this.transition(status, FlightPlanStatus.DRAFT);
  }
}
