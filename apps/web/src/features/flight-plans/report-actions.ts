import type { FlightPlanReport } from './types';

type ReportFinding = FlightPlanReport['findings'][number];

export function getFindingActionHref(planId: string, finding: ReportFinding): string | null {
  if (finding.actionTarget === null) return null;
  const query = new URLSearchParams();
  if (finding.actionTarget.waypointOrder !== undefined) {
    query.set('focusWaypointOrder', String(finding.actionTarget.waypointOrder));
  }
  if (finding.actionTarget.segmentIndex !== undefined) {
    query.set('focusSegmentIndex', String(finding.actionTarget.segmentIndex));
  }
  if (finding.actionTarget.timelineKey !== undefined) {
    query.set('focusTimelineKey', finding.actionTarget.timelineKey);
  }
  const suffix = query.toString();

  return suffix.length === 0 ? null : `/flight-plans/${planId}?${suffix}`;
}
