'use client';

import { AlertTriangle, BatteryCharging, MapPin, RefreshCw } from 'lucide-react';
import type { KeyboardEvent } from 'react';

import type { BatteryAnalysis } from '../api/analysis-api';

type BatteryResultsProps = Readonly<{
  analysis: BatteryAnalysis | undefined;
  error: boolean;
  isLoading: boolean;
  isPreviousResult: boolean;
  isRouteDirty: boolean;
  isRunning: boolean;
  onRetry(): void;
  onSelectTimelinePoint(timelineKey: string): void;
  previousAnalysis: BatteryAnalysis | undefined;
  selectedTimelineKey: string | null;
}>;

type TimelinePoint = BatteryAnalysis['timeline'][number];

const reasonLabels: Readonly<Record<string, string>> = {
  BATTERY_BASIS_UNAVAILABLE:
    'The selected drone does not provide a usable nominal flight-time basis.',
  BATTERY_NOMINAL_FLIGHT_TIME_UNAVAILABLE:
    'Nominal flight time is unavailable, so an estimate cannot be produced.',
  BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY:
    'The upper estimate consumes more than the available battery capacity.',
  BATTERY_RETURN_RESERVE_NOT_MET: 'The return-home estimate does not meet the configured reserve.',
  CLIMB_DATA_UNAVAILABLE: 'Route climb data is incomplete.',
  FACTOR_CAP_APPLIED: 'One or more model factors reached the configured MVP cap.',
  PAYLOAD_UNKNOWN: 'Payload data is unavailable and was not invented.',
  TEMPERATURE_DATA_PARTIAL: 'Temperature coverage is partial.',
  WEATHER_DATA_PARTIAL: 'Weather coverage is partial.',
  WEATHER_DATA_STALE: 'Weather data is stale.',
};

function percentage(value: number | null): string {
  return value === null ? 'Not available' : `${value.toFixed(1)}%`;
}

function milliampHours(value: number | null): string {
  return value === null ? 'Not available' : `${value.toFixed(0)} mAh`;
}

function duration(seconds: number): string {
  const wholeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return minutes === 0 ? `${remainder}s` : `${minutes}m ${remainder}s`;
}

function distance(meters: number): string {
  return meters >= 1_000 ? `${(meters / 1_000).toFixed(2)} km` : `${meters.toFixed(0)} m`;
}

function eventLabel(point: TimelinePoint): string {
  if (point.eventType === 'MISSION_START') return 'Mission start';
  if (point.eventType === 'WAYPOINT_ARRIVAL')
    return `Waypoint ${point.waypointOrder ?? ''} arrival`;
  if (point.eventType === 'WAYPOINT_HOVER_COMPLETE')
    return `Waypoint ${point.waypointOrder ?? ''} hover complete`;
  if (point.eventType === 'RETURN_HOME_START') return 'Return Home begins';
  if (point.eventType === 'RETURN_HOME_COMPLETE') return 'Return Home complete';
  if (point.eventType === 'MISSION_COMPLETE') return 'Mission complete';
  return 'Route event';
}

function routeIdentity(point: TimelinePoint): string {
  if (point.segmentType === 'RETURN_HOME') return 'Return Home segment';
  if (point.waypointType === 'HOME') return 'Home Point';
  if (point.waypointOrder !== null) return `Waypoint ${point.waypointOrder}`;
  if (point.segmentIndex !== null) return `Segment ${point.segmentIndex + 1}`;
  return 'Route event';
}

function findingLabel(code: string): string {
  return reasonLabels[code] ?? 'A battery model limitation or route condition needs review.';
}

function confidenceLabel(
  level: NonNullable<BatteryAnalysis['estimate']>['confidence']['level'],
): string {
  if (level === 'HIGH') return 'High confidence';
  if (level === 'MEDIUM') return 'Medium confidence';
  if (level === 'LOW') return 'Low confidence';
  return 'Confidence unavailable';
}

function svgPoint(
  value: number,
  minimum: number,
  maximum: number,
  top: number,
  height: number,
): number {
  return top + ((maximum - value) / (maximum - minimum || 1)) * height;
}

function TimelineChart({
  analysis,
  onSelect,
  selectedTimelineKey,
}: Readonly<{
  analysis: BatteryAnalysis;
  onSelect(timelineKey: string): void;
  selectedTimelineKey: string | null;
}>) {
  const estimate = analysis.estimate;
  if (estimate === null || analysis.timeline.length === 0) return null;

  const points = analysis.timeline;
  const values = points.flatMap((point) => [
    point.lowerRemainingPercent,
    point.expectedRemainingPercent,
    point.upperRemainingPercent,
    estimate.reserve.thresholdPercent,
  ]);
  const minimum = Math.min(0, Math.floor(Math.min(...values) / 10) * 10);
  const maximum = Math.max(100, Math.ceil(Math.max(...values) / 10) * 10);
  const width = 720;
  const height = 280;
  const padding = { bottom: 36, left: 48, right: 16, top: 22 };
  const drawableWidth = width - padding.left - padding.right;
  const drawableHeight = height - padding.top - padding.bottom;
  const totalSeconds = Math.max(points.at(-1)?.cumulativeElapsedSeconds ?? 1, 1);
  const x = (point: TimelinePoint): number =>
    padding.left + (point.cumulativeElapsedSeconds / totalSeconds) * drawableWidth;
  const y = (value: number): number =>
    svgPoint(value, minimum, maximum, padding.top, drawableHeight);
  const polyline = (
    key: 'lowerRemainingPercent' | 'expectedRemainingPercent' | 'upperRemainingPercent',
  ) => points.map((point) => `${x(point)},${y(point[key])}`).join(' ');
  const keyDown = (event: KeyboardEvent<SVGCircleElement>, timelineKey: string): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(timelineKey);
  };
  const tickValues = [minimum, Math.round((minimum + maximum) / 2), maximum];
  const breachKeys = new Set(
    [estimate.reserve.capacityBreachTimelineKey, estimate.reserve.firstBreachTimelineKey].filter(
      (key): key is string => key !== null,
    ),
  );

  return (
    <figure aria-describedby="battery-timeline-description" className="space-y-2">
      <div className="overflow-x-auto border bg-background">
        <svg
          aria-label="Battery remaining percentage by elapsed mission time"
          className="min-w-[44rem]"
          height={height}
          role="img"
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
        >
          {tickValues.map((tick) => (
            <g key={tick}>
              <line
                stroke="currentColor"
                strokeDasharray="2 3"
                strokeOpacity="0.22"
                x1={padding.left}
                x2={width - padding.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text
                fill="currentColor"
                fontSize="11"
                textAnchor="end"
                x={padding.left - 7}
                y={y(tick) + 4}
              >
                {tick}%
              </text>
            </g>
          ))}
          <line
            stroke="currentColor"
            strokeDasharray="6 4"
            strokeWidth="1.5"
            x1={padding.left}
            x2={width - padding.right}
            y1={y(estimate.reserve.thresholdPercent)}
            y2={y(estimate.reserve.thresholdPercent)}
          />
          <text
            fill="currentColor"
            fontSize="11"
            x={width - padding.right}
            textAnchor="end"
            y={y(estimate.reserve.thresholdPercent) - 5}
          >
            Reserve {percentage(estimate.reserve.thresholdPercent)}
          </text>
          <polyline
            fill="none"
            points={polyline('lowerRemainingPercent')}
            stroke="#2563eb"
            strokeWidth="2"
          />
          <polyline
            fill="none"
            points={polyline('expectedRemainingPercent')}
            stroke="#0f766e"
            strokeWidth="3"
          />
          <polyline
            fill="none"
            points={polyline('upperRemainingPercent')}
            stroke="#b45309"
            strokeWidth="2"
          />
          {points.map((point) => {
            const selected = point.timelineKey === selectedTimelineKey;
            const breach = breachKeys.has(point.timelineKey);
            return (
              <circle
                aria-label={`${eventLabel(point)} at ${duration(point.cumulativeElapsedSeconds)}. Expected remaining ${percentage(point.expectedRemainingPercent)}.`}
                cx={x(point)}
                cy={y(point.expectedRemainingPercent)}
                fill={breach ? '#b91c1c' : selected ? '#0f172a' : '#ffffff'}
                key={point.timelineKey}
                onClick={() => onSelect(point.timelineKey)}
                onFocus={() => onSelect(point.timelineKey)}
                onKeyDown={(event) => keyDown(event, point.timelineKey)}
                r={selected ? 5 : 4}
                role="button"
                stroke="#0f172a"
                strokeWidth="1.5"
                tabIndex={0}
              >
                <title>{eventLabel(point)}</title>
              </circle>
            );
          })}
          <text fill="currentColor" fontSize="11" textAnchor="middle" x={width / 2} y={height - 6}>
            Elapsed mission time
          </text>
          <text
            fill="currentColor"
            fontSize="11"
            textAnchor="middle"
            transform={`translate(14 ${height / 2}) rotate(-90)`}
          >
            Remaining battery (%)
          </text>
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Lower estimate</span>
        <span>Expected estimate</span>
        <span>Upper estimate</span>
        <span>Dashed line: configured reserve</span>
        <span>Marked points: route events; red marker: reported breach</span>
      </div>
      <p className="text-xs text-muted-foreground" id="battery-timeline-description">
        Hover events keep route distance unchanged while elapsed time increases. Values are model
        estimates, not a guarantee of safe flight.
      </p>
    </figure>
  );
}

function TimelineDetail({
  analysis,
  point,
}: Readonly<{ analysis: BatteryAnalysis; point: TimelinePoint }>) {
  const estimate = analysis.estimate;
  if (estimate === null) return null;
  return (
    <section aria-live="polite" className="border p-3 text-sm" id="battery-timeline-detail">
      <h4 className="font-semibold">{eventLabel(point)}</h4>
      <p className="mt-1 text-muted-foreground">{routeIdentity(point)}</p>
      <dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Elapsed</dt>
          <dd>{duration(point.cumulativeElapsedSeconds)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Route distance</dt>
          <dd>{distance(point.cumulativeDistanceMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Lower / expected / upper remaining</dt>
          <dd>
            {percentage(point.lowerRemainingPercent)} / {percentage(point.expectedRemainingPercent)}{' '}
            / {percentage(point.upperRemainingPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expected / upper consumed</dt>
          <dd>
            {percentage(point.expectedCumulativeConsumptionPercent)} /{' '}
            {percentage(point.upperCumulativeConsumptionPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expected / upper reserve margin</dt>
          <dd>
            {percentage(point.expectedReserveMarginPercent)} /{' '}
            {percentage(point.upperReserveMarginPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expected / upper remaining capacity</dt>
          <dd>
            {milliampHours(point.expectedRemainingMilliampHours)} /{' '}
            {milliampHours(point.upperRemainingMilliampHours)}
          </dd>
        </div>
      </dl>
      <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer font-medium">Model assumptions and reasons</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {estimate.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
          {estimate.reasonCodes.map((code) => (
            <li key={code}>{findingLabel(code)}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function FactorDetails({
  estimate,
}: Readonly<{ estimate: NonNullable<BatteryAnalysis['estimate']> }>) {
  const factors = Object.entries(estimate.factorBreakdown).filter(([, value]) => value !== null);
  return (
    <details className="border p-3">
      <summary className="cursor-pointer font-medium">Factors and assumptions</summary>
      <ul className="mt-3 space-y-2 text-sm">
        {factors.map(([name, value]) => {
          const record =
            typeof value === 'object' && value !== null
              ? (value as Readonly<Record<string, unknown>>)
              : null;
          const status =
            typeof record?.status === 'string'
              ? record.status.replaceAll('_', ' ').toLowerCase()
              : 'included';
          const assumptions = Array.isArray(record?.assumptions)
            ? record.assumptions.filter((item): item is string => typeof item === 'string')
            : [];
          return (
            <li key={name}>
              <span className="font-medium">
                {name.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())}:
              </span>{' '}
              {status}
              {assumptions.length > 0 ? ` - ${assumptions.join(' ')}` : ''}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        Formula {estimate.formulaVersion}; factor configuration {estimate.factorConfigVersion};
        distribution {estimate.distributionStrategyVersion}.
      </p>
    </details>
  );
}

export function BatteryResults({
  analysis,
  error,
  isLoading,
  isPreviousResult,
  isRouteDirty,
  isRunning,
  onRetry,
  onSelectTimelinePoint,
  previousAnalysis,
  selectedTimelineKey,
}: BatteryResultsProps) {
  const visibleAnalysis = analysis ?? previousAnalysis;
  if (isLoading && visibleAnalysis === undefined) {
    return (
      <div aria-label="Loading battery estimate" className="space-y-3" role="status">
        <div className="h-32 animate-pulse border bg-muted" />
        <div className="h-52 animate-pulse border bg-muted" />
      </div>
    );
  }
  if (error && visibleAnalysis === undefined) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p>Battery details are unavailable right now. Retry before relying on this estimate.</p>
        <button
          className="inline-flex h-10 items-center gap-2 border px-3 text-sm font-medium"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry battery details
        </button>
      </div>
    );
  }
  if (visibleAnalysis === undefined) {
    return isRunning ? (
      <p className="text-sm text-muted-foreground">
        Battery estimates will appear when the analysis reaches the battery stage.
      </p>
    ) : null;
  }
  const estimate = visibleAnalysis.estimate;
  if (estimate === null) {
    return (
      <section aria-labelledby="battery-heading" className="space-y-3">
        <div className="flex items-start gap-2">
          <BatteryCharging aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h3 className="font-semibold" id="battery-heading">
              Battery
            </h3>
            <p className="text-sm text-muted-foreground">
              Battery estimation is not available for this analysis.
            </p>
          </div>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibleAnalysis.findings.map((finding) => (
            <li key={finding.code}>{finding.message}</li>
          ))}
        </ul>
      </section>
    );
  }
  const selectedPoint =
    visibleAnalysis.timeline.find((point) => point.timelineKey === selectedTimelineKey) ??
    visibleAnalysis.timeline[0];
  const returnHomePoint = visibleAnalysis.timeline.find(
    (point) => point.eventType === 'RETURN_HOME_START',
  );
  const blockers = visibleAnalysis.findings.filter((finding) => finding.isBlocker);

  return (
    <section aria-labelledby="battery-heading" className="space-y-4">
      <div className="flex items-start gap-2">
        <BatteryCharging aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div>
          <h3 className="font-semibold" id="battery-heading">
            Battery
          </h3>
          <p className="text-sm text-muted-foreground">
            Lower, expected, and upper estimates for the saved route.
          </p>
        </div>
      </div>
      {isPreviousResult ? (
        <p className="border p-3 text-sm" role="status">
          Showing the previous battery result while the new analysis is running.
        </p>
      ) : null}
      {isRouteDirty || visibleAnalysis.outdated ? (
        <p className="border border-warning p-3 text-sm" role="status">
          Outdated: this battery estimate belongs to route version {visibleAnalysis.routeVersion}.
          Save and analyze the updated route before relying on it.
        </p>
      ) : null}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Expected / upper consumption</dt>
          <dd>
            {percentage(estimate.scenarios.expected.consumptionPercent)} /{' '}
            {percentage(estimate.scenarios.upper.consumptionPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expected / upper Return Home remaining</dt>
          <dd>
            {percentage(estimate.scenarios.expected.finalRemainingPercent)} /{' '}
            {percentage(estimate.scenarios.upper.finalRemainingPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Configured reserve</dt>
          <dd>{percentage(estimate.reserve.thresholdPercent)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expected / upper reserve margin</dt>
          <dd>
            {percentage(estimate.reserve.expectedMarginPercent)} /{' '}
            {percentage(estimate.reserve.upperMarginPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Usable flight time / capacity</dt>
          <dd>
            {estimate.usableFlightTimeSeconds === null
              ? 'Not available'
              : duration(estimate.usableFlightTimeSeconds)}{' '}
            / {milliampHours(estimate.usableCapacityMilliampHours)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Battery blockers</dt>
          <dd>{blockers.length}</dd>
        </div>
      </dl>
      <section className="border p-3" aria-labelledby="battery-confidence-heading">
        <h4 className="font-semibold" id="battery-confidence-heading">
          {confidenceLabel(estimate.confidence.level)}
        </h4>
        <p className="mt-1 text-sm">
          Score:{' '}
          {estimate.confidence.score === null
            ? 'Not available'
            : `${estimate.confidence.score}/100`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Confidence describes estimate input quality, not the probability of safe flight. A
          high-confidence estimate can still show insufficient battery.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {estimate.confidence.reasons.map((reason) => (
            <li key={reason}>{findingLabel(reason)}</li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">
          Confidence version: {estimate.confidence.version}.
        </p>
      </section>
      <TimelineChart
        analysis={visibleAnalysis}
        onSelect={onSelectTimelinePoint}
        selectedTimelineKey={selectedPoint?.timelineKey ?? null}
      />
      {returnHomePoint === undefined ? null : (
        <p className="border-l-4 border-primary pl-3 text-sm">
          <span className="font-medium">Return Home:</span> begins at{' '}
          {duration(returnHomePoint.cumulativeElapsedSeconds)} with expected remaining{' '}
          {percentage(returnHomePoint.expectedRemainingPercent)}.
        </p>
      )}
      {selectedPoint === undefined ? null : (
        <TimelineDetail analysis={visibleAnalysis} point={selectedPoint} />
      )}
      <section aria-labelledby="battery-timeline-table-heading" className="space-y-2">
        <h4 className="font-semibold" id="battery-timeline-table-heading">
          Accessible timeline details
        </h4>
        <div className="max-h-72 overflow-auto border">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="p-2">Event</th>
                <th className="p-2">Route</th>
                <th className="p-2">Elapsed</th>
                <th className="p-2">Expected / upper remaining</th>
                <th className="p-2">Expected / upper reserve margin</th>
                <th className="p-2">State</th>
                <th className="p-2">Map</th>
              </tr>
            </thead>
            <tbody>
              {visibleAnalysis.timeline.map((point) => {
                const selected = point.timelineKey === selectedPoint?.timelineKey;
                const breach =
                  point.timelineKey === estimate.reserve.capacityBreachTimelineKey ||
                  point.timelineKey === estimate.reserve.firstBreachTimelineKey;
                return (
                  <tr className={selected ? 'bg-accent/50' : 'border-t'} key={point.timelineKey}>
                    <td className="p-2">
                      <button
                        aria-controls="battery-timeline-detail"
                        aria-pressed={selected}
                        className="text-left underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        id={`battery-timeline-${point.timelineKey}`}
                        onClick={() => onSelectTimelinePoint(point.timelineKey)}
                        type="button"
                      >
                        {eventLabel(point)}
                      </button>
                    </td>
                    <td className="p-2">{routeIdentity(point)}</td>
                    <td className="p-2">{duration(point.cumulativeElapsedSeconds)}</td>
                    <td className="p-2">
                      {percentage(point.expectedRemainingPercent)} /{' '}
                      {percentage(point.upperRemainingPercent)}
                    </td>
                    <td className="p-2">
                      {percentage(point.expectedReserveMarginPercent)} /{' '}
                      {percentage(point.upperReserveMarginPercent)}
                    </td>
                    <td className="p-2">
                      {breach
                        ? 'Reported breach'
                        : point.segmentType === 'RETURN_HOME'
                          ? 'Return Home'
                          : 'Estimated'}
                    </td>
                    <td className="p-2">
                      <button
                        aria-label={`Focus ${eventLabel(point)} on map`}
                        className="inline-flex size-8 items-center justify-center border"
                        onClick={() => onSelectTimelinePoint(point.timelineKey)}
                        type="button"
                      >
                        <MapPin aria-hidden="true" className="size-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby="battery-findings-heading" className="space-y-2">
        <h4 className="font-semibold" id="battery-findings-heading">
          Battery findings
        </h4>
        {visibleAnalysis.findings.length === 0 ? (
          <p className="border p-3 text-sm">No battery blocker was generated by this estimate.</p>
        ) : (
          visibleAnalysis.findings.map((finding) => (
            <article
              className="border p-3 text-sm"
              key={`${finding.code}-${finding.timelineKey ?? 'summary'}`}
            >
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {finding.message}
              </p>
              <p className="mt-1 text-muted-foreground">{findingLabel(finding.code)}</p>
              {finding.recommendation === null ? null : (
                <p className="mt-1 text-muted-foreground">{finding.recommendation}</p>
              )}
              {finding.timelineKey === null ? null : (
                <button
                  className="mt-2 inline-flex h-9 items-center gap-2 border px-2 text-xs font-medium"
                  onClick={() => onSelectTimelinePoint(finding.timelineKey as string)}
                  type="button"
                >
                  <MapPin aria-hidden="true" className="size-4" />
                  Focus timeline and map
                </button>
              )}
            </article>
          ))
        )}
      </section>
      <FactorDetails estimate={estimate} />
      <p className="border p-3 text-xs text-muted-foreground">
        Battery estimates are planning aids based on the saved route and available inputs. They do
        not guarantee safe operation, reserve availability, or aircraft performance.
      </p>
    </section>
  );
}
