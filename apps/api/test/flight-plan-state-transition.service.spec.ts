import { describe, expect, it } from 'vitest';

import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlanStateTransitionService } from '@api/modules/flight-plans/flight-plan-state-transition.service';
import { FlightPlanTransitionException } from '@api/modules/flight-plans/flight-plan-transition.exception';

const service = new FlightPlanStateTransitionService();

describe('FlightPlanStateTransitionService', () => {
  it.each([
    [FlightPlanStatus.DRAFT, FlightPlanStatus.ANALYZING, { analysisRequested: true }],
    [FlightPlanStatus.ANALYZING, FlightPlanStatus.DRAFT, {}],
    [FlightPlanStatus.ANALYZING, FlightPlanStatus.ANALYZED, { analysisOutcome: 'SUCCEEDED' }],
    [FlightPlanStatus.ANALYZING, FlightPlanStatus.ANALYSIS_FAILED, { analysisOutcome: 'FAILED' }],
    [FlightPlanStatus.ANALYSIS_FAILED, FlightPlanStatus.DRAFT, {}],
    [FlightPlanStatus.ANALYZED, FlightPlanStatus.DRAFT, {}],
    [
      FlightPlanStatus.ANALYZED,
      FlightPlanStatus.READY,
      { hasBlockingFindings: false, requiredDataCurrent: true },
    ],
    [FlightPlanStatus.READY, FlightPlanStatus.COMPLETED, {}],
    [FlightPlanStatus.READY, FlightPlanStatus.DRAFT, {}],
    [FlightPlanStatus.DRAFT, FlightPlanStatus.CANCELLED, {}],
    [FlightPlanStatus.ANALYZED, FlightPlanStatus.CANCELLED, {}],
    [FlightPlanStatus.ANALYSIS_FAILED, FlightPlanStatus.CANCELLED, {}],
    [FlightPlanStatus.READY, FlightPlanStatus.CANCELLED, {}],
  ] as const)(
    'allows %s to transition to %s only with valid context',
    (current, target, context) => {
      expect(service.canTransition(current, target, context)).toBe(true);
      expect(service.transition(current, target, context)).toBe(target);
    },
  );

  it.each([
    [FlightPlanStatus.DRAFT, FlightPlanStatus.ANALYZED, {}],
    [FlightPlanStatus.DRAFT, FlightPlanStatus.ANALYZING, {}],
    [FlightPlanStatus.ANALYZING, FlightPlanStatus.ANALYZED, { analysisOutcome: 'FAILED' }],
    [
      FlightPlanStatus.ANALYZING,
      FlightPlanStatus.ANALYSIS_FAILED,
      { analysisOutcome: 'SUCCEEDED' },
    ],
    [FlightPlanStatus.ANALYZED, FlightPlanStatus.READY, { hasBlockingFindings: true }],
    [FlightPlanStatus.ANALYZED, FlightPlanStatus.READY, { requiredDataCurrent: true }],
    [FlightPlanStatus.READY, FlightPlanStatus.ANALYZING, { analysisRequested: true }],
    [FlightPlanStatus.COMPLETED, FlightPlanStatus.READY, {}],
    [FlightPlanStatus.CANCELLED, FlightPlanStatus.DRAFT, {}],
  ] as const)('rejects invalid transition %s to %s', (current, target, context) => {
    expect(service.canTransition(current, target, context)).toBe(false);
    expect(() => service.transition(current, target, context)).toThrow(
      FlightPlanTransitionException,
    );
  });

  it('rejects unknown and same-state transitions without mutating state', () => {
    const current = FlightPlanStatus.ANALYZED;

    expect(service.canTransition(current, current)).toBe(false);
    expect(() => service.transition(current, current)).toThrow(FlightPlanTransitionException);
    expect(
      service.canTransition(current, 'UNKNOWN' as FlightPlanStatus, {
        hasBlockingFindings: false,
        requiredDataCurrent: true,
      }),
    ).toBe(false);
    expect(current).toBe(FlightPlanStatus.ANALYZED);
  });

  it('does not permit archive while analysis is active', () => {
    expect(service.canArchive(FlightPlanStatus.DRAFT)).toBe(true);
    expect(service.canArchive(FlightPlanStatus.READY)).toBe(true);
    expect(service.canArchive(FlightPlanStatus.ANALYZING)).toBe(false);
    expect(() => service.assertCanArchive(FlightPlanStatus.ANALYZING)).toThrow(
      FlightPlanTransitionException,
    );
  });

  it('returns an analysis-dependent plan to DRAFT when its input changes', () => {
    expect(service.resetAfterAnalysisInputChange(FlightPlanStatus.DRAFT)).toBe(
      FlightPlanStatus.DRAFT,
    );
    expect(service.resetAfterAnalysisInputChange(FlightPlanStatus.ANALYZED)).toBe(
      FlightPlanStatus.DRAFT,
    );
    expect(service.resetAfterAnalysisInputChange(FlightPlanStatus.READY)).toBe(
      FlightPlanStatus.DRAFT,
    );
    expect(service.resetAfterAnalysisInputChange(FlightPlanStatus.ANALYZING)).toBe(
      FlightPlanStatus.DRAFT,
    );
  });
});
