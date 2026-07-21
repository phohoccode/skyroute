'use client';

import { AlertTriangle, ChartNoAxesCombined, MapPin, RefreshCw } from 'lucide-react';

import type { TerrainAnalysis } from '../api/analysis-api';

type TerrainResultsProps = Readonly<{
  analysis: TerrainAnalysis | undefined;
  error: boolean;
  isLoading: boolean;
  onRetry(): void;
  onSelectSample(sampleKey: string): void;
  selectedSampleKey: string | null;
}>;

const chartWidth = 640;
const chartHeight = 220;
const chartPadding = { bottom: 28, left: 44, right: 12, top: 16 } as const;

function meters(value: number | null, fractionDigits = 0): string {
  return value === null ? 'Not available' : `${value.toFixed(fractionDigits)} m`;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function profileMessage(analysis: TerrainAnalysis): string {
  if (analysis.provider.state === 'NOT_RUN')
    return 'Terrain collection has not run for this analysis.';
  if (analysis.provider.state === 'UNAVAILABLE' || analysis.provider.status === 'FAILED') {
    return 'Terrain data is unavailable. No flat or estimated terrain profile is shown.';
  }
  if (analysis.provider.status === 'PARTIAL') {
    return 'Terrain coverage is partial. Dashed regions identify missing elevation data.';
  }
  return 'Terrain elevation is shown for the saved route, including Return to Home.';
}

function valuesForScale(samples: TerrainAnalysis['samples']): readonly number[] {
  return samples.flatMap((sample) =>
    [sample.terrainElevationMeters, sample.plannedAltitudeMeters].filter(
      (value): value is number => value !== null,
    ),
  );
}

function pathFor(
  samples: TerrainAnalysis['samples'],
  selector: (sample: TerrainAnalysis['samples'][number]) => number | null,
  x: (distance: number) => number,
  y: (value: number) => number,
): string[] {
  const paths: string[] = [];
  let points: string[] = [];
  for (const sample of samples) {
    const value = selector(sample);
    if (value === null) {
      if (points.length > 1) paths.push(`M ${points.join(' L ')}`);
      points = [];
      continue;
    }
    points.push(`${x(sample.cumulativeDistanceMeters)} ${y(value)}`);
  }
  if (points.length > 1) paths.push(`M ${points.join(' L ')}`);
  return paths;
}

function TerrainProfile({ analysis }: Readonly<{ analysis: TerrainAnalysis }>) {
  const values = valuesForScale(analysis.samples);
  if (values.length === 0) return null;
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const padding = Math.max(5, (maximum - minimum) * 0.1);
  const lower = minimum - padding;
  const upper = maximum + padding;
  const routeDistance = analysis.samples.at(-1)?.cumulativeDistanceMeters ?? 1;
  const innerWidth = chartWidth - chartPadding.left - chartPadding.right;
  const innerHeight = chartHeight - chartPadding.top - chartPadding.bottom;
  const x = (distance: number): number =>
    chartPadding.left + (distance / routeDistance) * innerWidth;
  const y = (value: number): number =>
    chartPadding.top + ((upper - value) / (upper - lower)) * innerHeight;
  const terrainPaths = pathFor(analysis.samples, (sample) => sample.terrainElevationMeters, x, y);
  const plannedPaths = pathFor(analysis.samples, (sample) => sample.plannedAltitudeMeters, x, y);
  const returnHome = analysis.samples.find((sample) => sample.segmentType === 'RETURN_HOME');
  return (
    <figure aria-labelledby="terrain-profile-heading" className="space-y-2">
      <h4 className="font-semibold" id="terrain-profile-heading">
        Terrain profile
      </h4>
      <div className="overflow-x-auto border bg-background p-2">
        <svg
          aria-describedby="terrain-profile-description"
          aria-label="Terrain elevation and planned altitude by cumulative route distance"
          className="min-w-[34rem]"
          role="img"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        >
          <line
            stroke="currentColor"
            strokeOpacity="0.25"
            x1={chartPadding.left}
            x2={chartPadding.left}
            y1={chartPadding.top}
            y2={chartHeight - chartPadding.bottom}
          />
          <line
            stroke="currentColor"
            strokeOpacity="0.25"
            x1={chartPadding.left}
            x2={chartWidth - chartPadding.right}
            y1={chartHeight - chartPadding.bottom}
            y2={chartHeight - chartPadding.bottom}
          />
          {analysis.gaps.map((gap) => (
            <rect
              aria-label="Missing elevation data"
              fill="none"
              height={innerHeight}
              key={`${gap.startDistanceMeters}-${gap.endDistanceMeters}`}
              stroke="currentColor"
              strokeDasharray="5 4"
              strokeOpacity="0.65"
              width={Math.max(2, x(gap.endDistanceMeters) - x(gap.startDistanceMeters))}
              x={x(gap.startDistanceMeters)}
              y={chartPadding.top}
            />
          ))}
          {terrainPaths.map((path, index) => (
            <path fill="none" key={`terrain-${index}`} d={path} stroke="#d97706" strokeWidth="2" />
          ))}
          {plannedPaths.map((path, index) => (
            <path
              fill="none"
              key={`planned-${index}`}
              d={path}
              stroke="#2563eb"
              strokeDasharray="6 3"
              strokeWidth="2"
            />
          ))}
          {returnHome === undefined ? null : (
            <>
              <line
                stroke="currentColor"
                strokeDasharray="3 3"
                strokeOpacity="0.6"
                x1={x(returnHome.cumulativeDistanceMeters)}
                x2={x(returnHome.cumulativeDistanceMeters)}
                y1={chartPadding.top}
                y2={chartHeight - chartPadding.bottom}
              />
              <text
                fontSize="11"
                x={x(returnHome.cumulativeDistanceMeters) + 4}
                y={chartPadding.top + 12}
              >
                Return to Home
              </text>
            </>
          )}
          <text fontSize="11" x="2" y={chartPadding.top + 4}>
            {upper.toFixed(0)} m
          </text>
          <text fontSize="11" x="2" y={chartHeight - chartPadding.bottom}>
            {lower.toFixed(0)} m
          </text>
          <text fontSize="11" x={chartPadding.left} y={chartHeight - 6}>
            0 m
          </text>
          <text
            fontSize="11"
            textAnchor="end"
            x={chartWidth - chartPadding.right}
            y={chartHeight - 6}
          >
            {routeDistance.toFixed(0)} m
          </text>
        </svg>
      </div>
      <p className="text-xs text-muted-foreground" id="terrain-profile-description">
        Solid line: terrain elevation. Dashed blue line: planned altitude. Dashed outlined bands:
        missing elevation data, not an interpolated terrain estimate.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Terrain elevation</span>
        <span>Planned altitude</span>
        <span>Missing elevation data</span>
      </div>
    </figure>
  );
}

export function TerrainResults({
  analysis,
  error,
  isLoading,
  onRetry,
  onSelectSample,
  selectedSampleKey,
}: TerrainResultsProps) {
  if (isLoading) {
    return (
      <div aria-label="Loading terrain analysis" className="space-y-3" role="status">
        <div className="h-28 animate-pulse border bg-muted" />
        <div className="h-20 animate-pulse border bg-muted" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p>Terrain details are unavailable right now. Retry before relying on this result.</p>
        <button
          className="inline-flex h-10 items-center gap-2 border px-3 text-sm font-medium"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry terrain details
        </button>
      </div>
    );
  }
  if (analysis === undefined) return null;
  const lowResolution = analysis.findings.some(
    (finding) => finding.code === 'TERRAIN_DATA_LOW_RESOLUTION',
  );
  return (
    <section aria-labelledby="terrain-heading" className="space-y-4">
      <div className="flex items-start gap-2">
        <ChartNoAxesCombined aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div>
          <h3 className="font-semibold" id="terrain-heading">
            Terrain
          </h3>
          <p className="text-sm text-muted-foreground">{profileMessage(analysis)}</p>
        </div>
      </div>
      {analysis.outdated ? (
        <p className="text-sm text-warning">
          Outdated: this terrain result belongs to route version {analysis.routeVersion}.
        </p>
      ) : null}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Coverage</dt>
          <dd>{percent(analysis.provider.coverage.ratio)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Minimum estimated clearance</dt>
          <dd>{meters(analysis.summary.minimumClearanceMeters, 1)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Missing route distance</dt>
          <dd>{meters(analysis.provider.coverage.missingDistanceMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Resolution</dt>
          <dd>{meters(analysis.provider.horizontalResolutionMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Samples available</dt>
          <dd>
            {analysis.provider.coverage.successfulSampleCount} of{' '}
            {analysis.provider.coverage.requestedSampleCount}
          </dd>
        </div>
      </dl>
      {lowResolution ? (
        <p className="text-sm text-warning" role="status">
          Low resolution terrain data: profile detail is limited to the provider resolution.
        </p>
      ) : null}
      <TerrainProfile analysis={analysis} />
      {analysis.findings.length === 0 ? null : (
        <section aria-labelledby="terrain-findings-heading" className="space-y-2">
          <h4 className="font-semibold" id="terrain-findings-heading">
            Terrain warnings
          </h4>
          {analysis.findings.map((finding) => (
            <article
              className="border p-3 text-sm"
              key={`${finding.code}-${finding.sampleKey ?? 'summary'}`}
            >
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {finding.message}
              </p>
              {finding.measuredValue === null || finding.threshold === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  Measured {meters(finding.measuredValue, 1)}; threshold{' '}
                  {meters(finding.threshold, 1)}.
                </p>
              )}
              {finding.recommendation === null ? null : (
                <p className="mt-1 text-muted-foreground">{finding.recommendation}</p>
              )}
              {finding.sampleKey === null ? null : (
                <button
                  className="mt-2 inline-flex h-9 items-center gap-2 border px-2 text-xs font-medium"
                  onClick={() => onSelectSample(finding.sampleKey as string)}
                  type="button"
                >
                  <MapPin aria-hidden="true" className="size-4" />
                  Focus map sample
                </button>
              )}
            </article>
          ))}
        </section>
      )}
      <section aria-labelledby="terrain-samples-heading" className="space-y-2">
        <h4 className="font-semibold" id="terrain-samples-heading">
          Terrain sample details
        </h4>
        <div className="max-h-64 overflow-auto border">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="p-2">Route</th>
                <th className="p-2">Terrain</th>
                <th className="p-2">Clearance</th>
                <th className="p-2">Status</th>
                <th className="p-2">Map</th>
              </tr>
            </thead>
            <tbody>
              {analysis.samples.map((sample) => (
                <tr
                  className={sample.sampleKey === selectedSampleKey ? 'bg-accent/50' : 'border-t'}
                  key={sample.sampleKey}
                >
                  <td className="p-2">
                    {sample.cumulativeDistanceMeters.toFixed(0)} m{' '}
                    {sample.segmentType === 'RETURN_HOME' ? '(return)' : ''}
                  </td>
                  <td className="p-2">{meters(sample.terrainElevationMeters, 1)}</td>
                  <td className="p-2">{meters(sample.clearanceMeters, 1)}</td>
                  <td className="p-2">
                    {sample.status === 'SUCCESS' ? 'Available' : 'Missing elevation data'}
                  </td>
                  <td className="p-2">
                    <button
                      aria-pressed={sample.sampleKey === selectedSampleKey}
                      className="inline-flex size-8 items-center justify-center border"
                      onClick={() => onSelectSample(sample.sampleKey)}
                      title="Focus map sample"
                      type="button"
                    >
                      <MapPin aria-hidden="true" className="size-4" />
                      <span className="sr-only">
                        Focus map sample at {sample.cumulativeDistanceMeters.toFixed(0)} metres
                      </span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section
        aria-label="Terrain source and limitations"
        className="border p-3 text-xs text-muted-foreground"
      >
        <p className="font-medium text-foreground">Terrain source and limitations</p>
        <p className="mt-2">
          {analysis.provider.name ?? 'Terrain provider'} DEM data does not include every obstacle,
          building, wire, tree, or moving object. It is not aviation-certified or survey data.
        </p>
        <p className="mt-2">
          Estimated clearance uses the current MVP altitude convention relative to Home and a shared
          provider datum. Verify local terrain and operating conditions before flight.
        </p>
        <p className="mt-2">
          Vertical datum: {analysis.provider.verticalDatum ?? 'Not available'}; source resolution:{' '}
          {meters(analysis.provider.horizontalResolutionMeters)}.
        </p>
        <p className="mt-2">Dataset: {analysis.provider.sourceDataset ?? 'Not available'}.</p>
        {analysis.provider.attribution.sourceUrl === null ? null : (
          <a
            className="mt-2 inline-block underline underline-offset-2"
            href={analysis.provider.attribution.sourceUrl}
            rel="noreferrer"
            target="_blank"
          >
            Provider source and attribution
          </a>
        )}
      </section>
    </section>
  );
}
