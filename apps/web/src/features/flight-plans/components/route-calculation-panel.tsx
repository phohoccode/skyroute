import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';

import type { RouteCalculation } from '../types';

type RouteCalculationPanelProps = Readonly<{
  calculation: RouteCalculation | undefined;
  error: string | undefined;
  isLoading: boolean;
  isOutdated: boolean;
  onRetry(): void;
}>;

const retryButtonClassName =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function formatDistance(value: number): string {
  return value >= 1_000 ? `${(value / 1_000).toFixed(2)} km` : `${value.toFixed(0)} m`;
}

function formatDuration(value: number): string {
  const rounded = Math.round(value);
  const hours = Math.floor(rounded / 3_600);
  const minutes = Math.floor((rounded % 3_600) / 60);
  const seconds = rounded % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function eventLabel(event: RouteCalculation['timeline'][number]): string {
  switch (event.eventType) {
    case 'MISSION_START':
      return 'Mission start';
    case 'RETURN_HOME':
      return 'Return home';
    case 'WAYPOINT_ARRIVAL':
      return `Waypoint ${event.point.order} arrival`;
    case 'WAYPOINT_DEPARTURE':
      return `Waypoint ${event.point.order} departure`;
  }
}

export function RouteCalculationPanel({
  calculation,
  error,
  isLoading,
  isOutdated,
  onRetry,
}: RouteCalculationPanelProps) {
  if (isOutdated) {
    return (
      <p className="border border-warning p-3 text-sm" role="status">
        Route calculation is outdated until local changes are saved.
      </p>
    );
  }
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Calculating saved route...
      </p>
    );
  }
  if (error !== undefined) {
    return (
      <div className="space-y-3" role="alert">
        <p className="flex gap-2 text-sm text-destructive">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
        <button className={retryButtonClassName} onClick={onRetry} type="button">
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry calculation
        </button>
      </div>
    );
  }
  if (calculation === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        Save a complete route to calculate distance, travel time, hover time, and return time.
      </p>
    );
  }

  const metrics: readonly Readonly<{ label: string; value: string }>[] = [
    { label: 'Total distance', value: formatDistance(calculation.kpis.totalDistanceMeters) },
    { label: 'Estimated total time', value: formatDuration(calculation.kpis.totalMissionSeconds) },
    { label: 'Travel time', value: formatDuration(calculation.kpis.totalTravelSeconds) },
    { label: 'Hover time', value: formatDuration(calculation.kpis.totalHoverSeconds) },
    { label: 'Return time', value: formatDuration(calculation.kpis.returnTravelSeconds) },
  ];

  return (
    <div className="space-y-5">
      <dl className="grid gap-3 sm:grid-cols-2">
        {metrics.map((metric) => (
          <div className="border p-3" key={metric.label}>
            <dt className="text-xs text-muted-foreground">{metric.label}</dt>
            <dd className="mt-1 text-sm font-semibold">{metric.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Calculation version {calculation.calculationVersion}. Return speed:{' '}
        {calculation.kpis.returnSpeedMps} m/s from the final waypoint. Reserve time is not applied
        in this MVP calculation.
      </p>
      {calculation.diagnostics.length === 0 ? null : (
        <ul className="space-y-2 border border-warning p-3 text-sm" aria-label="Route diagnostics">
          {calculation.diagnostics.map((diagnostic) => (
            <li
              className="flex gap-2"
              key={`${diagnostic.code}-${diagnostic.segmentIndices.join('-')}`}
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{diagnostic.message}</span>
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="route-timeline-heading">
        <h4 className="text-sm font-semibold" id="route-timeline-heading">
          Route timeline
        </h4>
        <ol className="mt-3 space-y-2 border-l pl-4 text-sm">
          {calculation.timeline.map((event, index) => (
            <li key={`${event.eventType}-${event.point.order}-${index}`}>
              <p className="font-medium">{eventLabel(event)}</p>
              <p className="text-muted-foreground">
                {formatDuration(event.arrivalElapsedSeconds)} elapsed,{' '}
                {formatDistance(event.cumulativeDistanceMeters)} cumulative
                {event.hoverSeconds > 0 ? `, ${formatDuration(event.hoverSeconds)} hover` : ''}.
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
