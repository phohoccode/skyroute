'use client';

import {
  AlertTriangle,
  CloudRain,
  Compass,
  LoaderCircle,
  RefreshCw,
  ShieldBan,
  Thermometer,
  Wind,
} from 'lucide-react';

import type { WeatherAnalysis } from '../api/analysis-api';
import {
  compassDirection,
  confidenceReason,
  formatNumber,
  formatTimestamp,
  formatVisibility,
  sampleLabel,
  windDirectionText,
} from './weather-format';

type WeatherResultsProps = Readonly<{
  analysis: WeatherAnalysis | undefined;
  error: boolean;
  isLoading: boolean;
  isPreviousResult: boolean;
  isRefreshing: boolean;
  isRouteDirty: boolean;
  onRefresh(): void;
  onRetry(): void;
  onSelectSample(sampleKey: string): void;
  previousAnalysis: WeatherAnalysis | undefined;
  selectedSampleKey: string | null;
}>;

function providerMessage(analysis: WeatherAnalysis): string {
  if (analysis.provider.state === 'NOT_RUN')
    return 'Weather collection has not run for this analysis.';
  if (analysis.provider.state === 'UNAVAILABLE' || analysis.provider.status === 'FAILED') {
    return 'Weather results are unavailable for this analysis. The route and restricted-zone results remain available.';
  }
  if (analysis.provider.status === 'PARTIAL') {
    return 'Weather results are partial. Review unavailable and stale route samples before relying on this result.';
  }
  return 'Weather forecast data was collected for the saved route.';
}

function statusText(sample: WeatherAnalysis['samples'][number]): string {
  if (sample.status === 'STALE_FALLBACK') return 'Stale cached data';
  if (sample.status === 'UNSUPPORTED') return 'Forecast time unavailable';
  if (sample.status === 'FAILED') return 'Weather sample unavailable';
  if (sample.status === 'MISSING_FIELDS') return 'Some weather fields unavailable';
  return 'Fresh forecast data';
}

function findingLabel(finding: WeatherAnalysis['findings'][number]): string {
  if (finding.isBlocker) return 'Blocker';
  return finding.severity === 'WARNING' ? 'Warning' : 'Information';
}

function SampleCard({
  findings,
  onSelect,
  sample,
  selected,
}: Readonly<{
  findings: readonly WeatherAnalysis['findings'][number][];
  onSelect(sampleKey: string): void;
  sample: WeatherAnalysis['samples'][number];
  selected: boolean;
}>) {
  const compassLabel = compassDirection(sample.windDirectionDegrees);
  return (
    <article
      aria-labelledby={`weather-sample-${sample.sampleKey}`}
      className={selected ? 'border-2 border-primary bg-accent/40 p-3' : 'border p-3'}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h5 className="font-medium" id={`weather-sample-${sample.sampleKey}`}>
            {sampleLabel(sample)}
          </h5>
          <p className="mt-1 text-xs text-muted-foreground">{statusText(sample)}</p>
        </div>
        <button
          aria-pressed={selected}
          className="inline-flex h-9 items-center gap-2 border px-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onSelect(sample.sampleKey)}
          type="button"
        >
          <Compass aria-hidden="true" className="size-4" />
          Focus map
        </button>
      </div>
      <dl className="mt-3 grid gap-x-3 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Sustained wind</dt>
          <dd>{formatNumber(sample.windSpeedMetersPerSecond, 'm/s')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Gust</dt>
          <dd>{formatNumber(sample.windGustMetersPerSecond, 'm/s')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Wind direction</dt>
          <dd className="flex items-center gap-2">
            {sample.windDirectionDegrees === null ? null : (
              <span
                aria-hidden="true"
                className="inline-block text-base"
                style={{ transform: `rotate(${sample.windDirectionDegrees}deg)` }}
              >
                {'\u2191'}
              </span>
            )}
            <span aria-label={windDirectionText(sample.windDirectionDegrees)}>
              {sample.windDirectionDegrees === null || compassLabel === null
                ? 'Direction unavailable'
                : `${sample.windDirectionDegrees.toFixed(0)} degrees ${compassLabel}`}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Temperature</dt>
          <dd>{formatNumber(sample.temperatureCelsius, 'degrees C')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Precipitation</dt>
          <dd>{formatNumber(sample.precipitationAmountMillimeters, 'mm')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Precipitation probability</dt>
          <dd>{formatNumber(sample.precipitationProbabilityPercent, '%', 0)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Visibility</dt>
          <dd>{formatVisibility(sample.visibilityMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Condition</dt>
          <dd>{sample.condition ?? 'Not available'}</dd>
        </div>
      </dl>
      <dl className="mt-3 space-y-1 border-t pt-3 text-xs text-muted-foreground">
        <div>
          <dt className="inline">Mission target: </dt>
          <dd className="inline">{formatTimestamp(sample.targetAt)}</dd>
        </div>
        <div>
          <dt className="inline">Forecast record: </dt>
          <dd className="inline">{formatTimestamp(sample.forecastAt)}</dd>
        </div>
        <div>
          <dt className="inline">Fetched: </dt>
          <dd className="inline">{formatTimestamp(sample.fetchedAt)}</dd>
        </div>
        <div>
          <dt className="inline">Fresh until: </dt>
          <dd className="inline">{formatTimestamp(sample.expiresAt)}</dd>
        </div>
        {sample.freshness === 'STALE_FALLBACK' ? (
          <div>
            <dt className="inline">Stale age: </dt>
            <dd className="inline">
              {sample.staleAgeSeconds === null
                ? 'Not available'
                : `${sample.staleAgeSeconds} seconds`}
            </dd>
          </div>
        ) : null}
      </dl>
      {sample.failureCode === null ? null : (
        <p className="mt-3 text-sm text-warning" role="status">
          Forecast data could not be collected for this sample. Adjust the scheduled time or refresh
          closer to departure.
        </p>
      )}
      {findings.length === 0 ? null : (
        <div className="mt-3 space-y-2 border-t pt-3">
          {findings.map((finding) => (
            <div className="text-sm" key={`${finding.code}-${finding.sampleKey ?? 'summary'}`}>
              <p className="flex items-start gap-2 font-medium">
                {finding.isBlocker ? (
                  <ShieldBan aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                )}
                {findingLabel(finding)}: {finding.message}
              </p>
              {finding.measuredValue === null || finding.threshold === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  Measured {String(finding.measuredValue)}; threshold {finding.threshold}.
                </p>
              )}
              {finding.recommendation === null ? null : (
                <p className="mt-1 text-muted-foreground">{finding.recommendation}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

export function WeatherResults({
  analysis,
  error,
  isLoading,
  isPreviousResult,
  isRefreshing,
  isRouteDirty,
  onRefresh,
  onRetry,
  onSelectSample,
  previousAnalysis,
  selectedSampleKey,
}: WeatherResultsProps) {
  if (isLoading) {
    return (
      <div aria-label="Loading weather analysis" className="space-y-3" role="status">
        <div className="h-20 animate-pulse border bg-muted" />
        <div className="h-40 animate-pulse border bg-muted" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p>Weather details are unavailable right now. Retry before relying on this result.</p>
        <button
          className="inline-flex h-10 items-center gap-2 border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry weather details
        </button>
      </div>
    );
  }
  if (analysis === undefined) {
    return previousAnalysis === undefined ? null : (
      <p className="text-sm text-muted-foreground">
        Previous weather result remains available below.
      </p>
    );
  }

  const blockers = analysis.findings.filter((finding) => finding.isBlocker);
  const warnings = analysis.findings.filter((finding) => !finding.isBlocker);
  const home = analysis.samples.find((sample) => sample.sampleType === 'HOME');
  const routeSamples = analysis.samples.filter((sample) => sample.sampleType !== 'HOME');
  const canRefresh = analysis.refresh.eligible && !isPreviousResult;
  const percent =
    analysis.provider.coverage.usableSampleRatio === null
      ? 'Not available'
      : `${Math.round(analysis.provider.coverage.usableSampleRatio * 100)}%`;

  return (
    <section aria-label="Weather analysis" className="space-y-4">
      <div aria-live="polite" className="sr-only" role="status">
        {isRefreshing ? 'Weather refresh started.' : ''}
      </div>
      {isPreviousResult && previousAnalysis !== undefined ? (
        <p className="border border-warning p-3 text-sm" role="status">
          Previous weather result is shown while the new analysis is running. Results from separate
          analysis attempts are not combined.
        </p>
      ) : null}
      <section className="space-y-3 border p-3" aria-labelledby="weather-summary-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-semibold" id="weather-summary-heading">
              Weather summary
            </h4>
            <p className="mt-1 text-sm text-muted-foreground">{providerMessage(analysis)}</p>
          </div>
          <button
            className="inline-flex h-10 items-center gap-2 border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={!canRefresh || isRefreshing}
            onClick={onRefresh}
            type="button"
          >
            {isRefreshing ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <RefreshCw aria-hidden="true" className="size-4" />
            )}
            Fetch updated weather data
          </button>
        </div>
        {analysis.outdated || isRouteDirty ? (
          <p className="text-sm text-warning" role="status">
            {isRouteDirty
              ? 'This weather result reflects the saved route, not unsaved local changes.'
              : `Outdated: this result uses route version ${analysis.routeVersion}.`}
          </p>
        ) : null}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Provider status</dt>
            <dd>{analysis.provider.status ?? analysis.provider.state}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Confidence</dt>
            <dd>
              {analysis.provider.confidenceLevel === null
                ? 'Unavailable'
                : `${analysis.provider.confidenceLevel} ${analysis.provider.confidence ?? 'Not available'}`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Route coverage</dt>
            <dd>
              {percent} ({analysis.provider.coverage.usableSampleCount}/
              {analysis.provider.coverage.sampleCount} usable samples)
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Data freshness</dt>
            <dd>{analysis.provider.freshness?.replace('_', ' ') ?? 'Not available'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Wind limit used</dt>
            <dd>{formatNumber(analysis.provider.effectiveWindLimitMps, 'm/s')}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Findings</dt>
            <dd>
              {blockers.length} blocker{blockers.length === 1 ? '' : 's'}, {warnings.length} warning
              {warnings.length === 1 ? '' : 's'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Source</dt>
            <dd>{analysis.provider.name ?? 'Not available'}</dd>
          </div>
        </dl>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Confidence details</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {analysis.provider.confidenceReasons.map((reason) => (
              <li key={reason}>{confidenceReason(reason)}</li>
            ))}
          </ul>
          <p className="mt-2 text-muted-foreground">
            Confidence is a data-quality heuristic, not a flight-safety probability or operational
            approval.
          </p>
        </details>
      </section>
      {blockers.length === 0 ? null : (
        <section
          className="space-y-2 border border-destructive p-3"
          aria-labelledby="weather-blockers-heading"
        >
          <h4 className="flex items-center gap-2 font-semibold" id="weather-blockers-heading">
            <ShieldBan aria-hidden="true" className="size-4" />
            Weather blockers
          </h4>
          {blockers.map((finding) => (
            <p key={`${finding.code}-${finding.sampleKey ?? 'summary'}`} className="text-sm">
              {finding.message} {finding.recommendation ?? ''}
            </p>
          ))}
        </section>
      )}
      {warnings.filter((finding) => finding.sampleKey === null).length === 0 ? null : (
        <section
          aria-labelledby="weather-warnings-heading"
          className="space-y-2 border border-warning p-3"
        >
          <h4 className="flex items-center gap-2 font-semibold" id="weather-warnings-heading">
            <AlertTriangle aria-hidden="true" className="size-4" />
            Weather warnings
          </h4>
          {warnings
            .filter((finding) => finding.sampleKey === null)
            .map((finding) => (
              <p key={`${finding.code}-summary`} className="text-sm">
                {finding.message} {finding.recommendation ?? ''}
              </p>
            ))}
        </section>
      )}
      {home === undefined ? null : (
        <section className="space-y-2" aria-labelledby="weather-home-heading">
          <h4 className="font-semibold" id="weather-home-heading">
            Home weather
          </h4>
          <SampleCard
            findings={analysis.findings.filter((finding) => finding.sampleKey === home.sampleKey)}
            onSelect={onSelectSample}
            sample={home}
            selected={selectedSampleKey === home.sampleKey}
          />
        </section>
      )}
      <section className="space-y-2" aria-labelledby="weather-route-heading">
        <h4 className="font-semibold" id="weather-route-heading">
          Route weather samples
        </h4>
        {routeSamples.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No representative route samples were generated from the available forecast data.
          </p>
        ) : (
          <div className="space-y-3">
            {routeSamples.map((sample) => (
              <SampleCard
                findings={analysis.findings.filter(
                  (finding) => finding.sampleKey === sample.sampleKey,
                )}
                key={sample.sampleKey}
                onSelect={onSelectSample}
                sample={sample}
                selected={selectedSampleKey === sample.sampleKey}
              />
            ))}
          </div>
        )}
      </section>
      <section
        className="border p-3 text-xs text-muted-foreground"
        aria-label="Weather source and limitations"
      >
        <p className="flex items-center gap-2 font-medium text-foreground">
          <CloudRain aria-hidden="true" className="size-4" />
          Weather source
        </p>
        <p className="mt-2">
          {analysis.provider.name ?? 'Weather provider'} forecast data supports planning and can
          change. It does not replace official aviation or meteorological sources.
        </p>
        {analysis.provider.attribution.required &&
        analysis.provider.attribution.licenseUrl !== null ? (
          <a
            className="mt-2 inline-block underline underline-offset-2"
            href={analysis.provider.attribution.licenseUrl}
            rel="noreferrer"
            target="_blank"
          >
            Provider attribution and license
          </a>
        ) : null}
        <p className="mt-2 flex items-center gap-2">
          <Thermometer aria-hidden="true" className="size-4" />
          Temperature is displayed as forecast information; no drone temperature operating limit is
          evaluated in this MVP.
        </p>
        <p className="mt-2 flex items-center gap-2">
          <Wind aria-hidden="true" className="size-4" />
          Wind direction indicates where wind is coming from, as supplied by Open-Meteo.
        </p>
      </section>
    </section>
  );
}
