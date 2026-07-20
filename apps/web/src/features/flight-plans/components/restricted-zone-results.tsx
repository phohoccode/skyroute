'use client';

import {
  AlertTriangle,
  CircleAlert,
  LoaderCircle,
  MapPinned,
  RefreshCw,
  ShieldBan,
} from 'lucide-react';

import type { RestrictedZoneAnalysis, RestrictedZoneAnalysisZone } from '../api/analysis-api';

type RestrictedZoneResultsProps = Readonly<{
  analysis: RestrictedZoneAnalysis | undefined;
  error: boolean;
  isLoading: boolean;
  isOutdated: boolean;
  isRouteDirty: boolean;
  onRetry(): void;
  onSelect(zoneId: string, findingKey: string): void;
  selectedFindingKey: string | null;
}>;

function formatDistance(distanceMeters: number | null): string {
  return distanceMeters === null ? 'Distance unavailable' : `${distanceMeters.toFixed(1)} m`;
}

function FindingButton({
  finding,
  onSelect,
  selected,
  zone,
}: Readonly<{
  finding: RestrictedZoneAnalysisZone['findings'][number];
  onSelect(zoneId: string, findingKey: string): void;
  selected: boolean;
  zone: RestrictedZoneAnalysisZone;
}>) {
  const context =
    finding.segment === null
      ? 'Route context unavailable'
      : finding.segment.isReturnHome
        ? `Return to Home segment ${finding.segment.index + 1}`
        : `Segment ${finding.segment.index + 1}: waypoint ${finding.segment.fromWaypointOrder} to ${finding.segment.toWaypointOrder}`;

  return (
    <button
      aria-pressed={selected}
      className={
        selected
          ? 'w-full border-2 border-primary bg-accent p-3 text-left text-sm'
          : 'w-full border p-3 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      }
      onClick={() => onSelect(zone.id, finding.key)}
      type="button"
    >
      <span className="flex items-start gap-2 font-medium">
        {finding.isBlocker ? (
          <ShieldBan aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        ) : (
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        )}
        {finding.isBlocker ? 'Blocked route intersection' : `${finding.relationship} finding`}
      </span>
      <span className="mt-1 block text-muted-foreground">{context}</span>
      <span className="mt-1 block text-muted-foreground">
        {formatDistance(finding.distanceMeters)}
      </span>
    </button>
  );
}

export function RestrictedZoneResults({
  analysis,
  error,
  isLoading,
  isOutdated,
  isRouteDirty,
  onRetry,
  onSelect,
  selectedFindingKey,
}: RestrictedZoneResultsProps) {
  if (isRouteDirty) {
    return <p className="text-sm text-warning">Save route changes before viewing this analysis.</p>;
  }
  if (isOutdated) {
    return (
      <p className="text-sm text-warning">This zone result is outdated for the current route.</p>
    );
  }
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Loading restricted-zone findings.
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p className="flex gap-2 text-sm">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Restricted-zone details are unavailable. Retry before relying on this result.
        </p>
        <button
          className="inline-flex h-10 items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry zone details
        </button>
      </div>
    );
  }
  if (analysis === undefined) return null;
  if (analysis.provider.state === 'NOT_RUN') {
    return (
      <p className="text-sm text-muted-foreground">
        Restricted-zone checks have not run for this analysis.
      </p>
    );
  }
  if (analysis.provider.state === 'UNAVAILABLE') {
    return (
      <p className="text-sm text-warning">
        Restricted-zone results are unavailable for this analysis.
      </p>
    );
  }
  if (analysis.zones.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No restricted-zone findings were returned for the analyzed route. Verify current local
        requirements before flight.
      </p>
    );
  }

  return (
    <section aria-label="Restricted-zone findings" className="space-y-3">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <MapPinned aria-hidden="true" className="size-4" />
        Restricted-zone data is {analysis.provider.freshness?.toLowerCase() ?? 'unavailable'} for
        the scheduled flight time.
      </p>
      {analysis.zones.map((zone) => (
        <div className="space-y-2 border p-3" key={zone.id}>
          <p className="font-medium">{zone.name}</p>
          <p className="text-sm text-muted-foreground">
            {zone.type === 'PROHIBITED' ? 'Prohibited zone' : 'Warning zone'} | {zone.source.name} v
            {zone.source.version}
          </p>
          {zone.findings.map((finding) => (
            <FindingButton
              finding={finding}
              key={finding.key}
              onSelect={onSelect}
              selected={selectedFindingKey === finding.key}
              zone={zone}
            />
          ))}
        </div>
      ))}
    </section>
  );
}
