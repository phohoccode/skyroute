'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileWarning,
  LoaderCircle,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import {
  confirmFlightLog,
  flightLogQueryKeys,
  getFlightLog,
  markFlightLogInvalid,
} from '../api/flight-log-api';
import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import type { FlightLogDetail, FlightLogMetric } from '../types';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';

const secondaryButtonClassName =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClassName =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

const metricLabels: Record<string, string> = {
  BATTERY_CONSUMPTION: 'Battery consumption',
  BATTERY_REMAINING: 'Battery remaining',
  DISTANCE: 'Distance',
  DURATION: 'Duration',
};

function formatDate(value: string | null): string {
  if (value === null) return 'Unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function numberWithUnit(value: string | null, unit: string): string {
  if (value === null) return 'Unavailable';
  if (unit === 'percentage_points') return `${value} percentage points`;
  if (unit === 'seconds') return `${value} seconds`;
  if (unit === 'meters') return `${value} m`;
  return `${value} ${unit}`;
}

function processingText(log: FlightLogDetail): string {
  if (log.processing === null) return 'Manual entry: no background processing required';
  return log.processing.status.replaceAll('_', ' ');
}

function QualitySummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  const Icon =
    log.quality.status === 'CONFIRMED'
      ? CheckCircle2
      : log.quality.status === 'INVALID'
        ? ShieldAlert
        : Clock3;
  return (
    <section aria-labelledby="flight-log-status-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="flight-log-status-heading">
        Quality and processing
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="flex gap-3">
          <Icon aria-hidden="true" className="mt-0.5 size-5 text-primary" />
          <div>
            <p className="font-medium">Quality: {log.quality.status}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Reason: {log.quality.reasonCode.replaceAll('_', ' ')}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Updated {formatDate(log.quality.updatedAt)}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <Clock3 aria-hidden="true" className="mt-0.5 size-5 text-primary" />
          <div>
            <p className="font-medium">Processing: {processingText(log)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {log.processing?.failureCode === null || log.processing === null
                ? 'No processing failure reported.'
                : `Failure: ${log.processing.failureCode}`}
            </p>
            {log.processing?.startedAt === null || log.processing === null ? null : (
              <p className="mt-1 text-sm text-muted-foreground">
                Started {formatDate(log.processing.startedAt)}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function SecurityScanSummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  const scan = log.securityScan;
  if (scan === null) return null;
  const descriptions = {
    CLEAN: 'Security scan passed. The trusted file can be processed.',
    INFECTED:
      'The file was rejected by the security scan and was not processed. Upload a different CSV file.',
    LEGACY_TRUSTED:
      'This file predates security scanning and retains its explicit legacy-trusted status.',
    QUARANTINED: 'The file is isolated and waiting to be queued for a security scan.',
    SCANNING: 'The isolated file is being scanned. It has not been sent to the CSV parser.',
    SCAN_FAILED:
      'The security scanner is unavailable. The file remains isolated and was not processed. Try a new upload later.',
    SCAN_QUEUED: 'The file is isolated and queued for a security scan.',
  } as const;
  const label = scan.status.replaceAll('_', ' ').toLowerCase();
  return (
    <section aria-labelledby="security-scan-heading" className="border-b py-6" role="status">
      <div className="flex gap-3">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 text-primary" />
        <div>
          <h2 className="text-lg font-semibold" id="security-scan-heading">
            Security scan: {label}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{descriptions[scan.status]}</p>
          {scan.startedAt === null ? null : (
            <p className="mt-1 text-sm text-muted-foreground">
              Scan started {formatDate(scan.startedAt)}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function MetricTable({ metrics }: Readonly<{ metrics: readonly FlightLogMetric[] }>) {
  if (metrics.length === 0)
    return (
      <p className="mt-3 text-sm text-muted-foreground">
        Metrics become available after a CSV-derived log finishes processing.
      </p>
    );
  return (
    <div className="mt-4 overflow-x-auto border">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-muted text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-4 py-3">Metric</th>
            <th className="px-4 py-3">Predicted</th>
            <th className="px-4 py-3">Actual</th>
            <th className="px-4 py-3">Absolute error</th>
            <th className="px-4 py-3">Percentage error</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => (
            <tr className="border-t" key={metric.code}>
              <th className="px-4 py-3 font-medium" scope="row">
                {metricLabels[metric.code] ?? metric.code}
              </th>
              <td className="px-4 py-3">{numberWithUnit(metric.predictedValue, metric.unit)}</td>
              <td className="px-4 py-3">{numberWithUnit(metric.actualValue, metric.unit)}</td>
              <td className="px-4 py-3">{numberWithUnit(metric.absoluteError, metric.unit)}</td>
              <td className="px-4 py-3">
                {metric.status === 'UNDEFINED_PERCENTAGE'
                  ? 'Not defined (actual value is zero)'
                  : metric.percentageError === null
                    ? 'Unavailable'
                    : `${metric.percentageError}%`}
              </td>
              <td className="px-4 py-3">{metric.status.replaceAll('_', ' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActualSummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  return (
    <section aria-labelledby="actual-summary-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="actual-summary-heading">
        Actual flight summary
      </h2>
      <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Definition label="Samples" value={String(log.sampleCount)} />
        <Definition label="Start" value={formatDate(log.actual.startedAt)} />
        <Definition label="End" value={formatDate(log.actual.endedAt)} />
        <Definition
          label="Duration"
          value={numberWithUnit(log.actual.durationSeconds, 'seconds')}
        />
        <Definition label="Distance" value={numberWithUnit(log.actual.distanceMeters, 'meters')} />
        <Definition
          label="Battery start"
          value={numberWithUnit(log.actual.batteryStartPercent, 'percentage_points')}
        />
        <Definition
          label="Battery end"
          value={numberWithUnit(log.actual.batteryEndPercent, 'percentage_points')}
        />
        <Definition
          label="Battery consumed"
          value={numberWithUnit(log.actual.batteryConsumedPercent, 'percentage_points')}
        />
      </dl>
    </section>
  );
}

function ReferenceSummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  const snapshot = log.predictionSnapshot;
  return (
    <section aria-labelledby="prediction-reference-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="prediction-reference-heading">
        Prediction reference
      </h2>
      {snapshot === null ? (
        <p className="mt-3 text-sm text-muted-foreground">
          No eligible historical prediction reference was captured for this Flight Log.
        </p>
      ) : (
        <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Definition label="Analysis" value={snapshot.analysisId} />
          <Definition label="Analysis completed" value={formatDate(snapshot.analysisCompletedAt)} />
          <Definition label="Historical route version" value={String(snapshot.routeVersion)} />
          <Definition
            label="Battery formula"
            value={snapshot.batteryFormulaVersion ?? 'Unavailable'}
          />
          <Definition label="Snapshot version" value={snapshot.version} />
          <Definition label="Rule version" value={snapshot.ruleVersion} />
        </dl>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        This comparison uses the immutable prediction snapshot captured with the Flight Log, not the
        current live Flight Plan.
      </p>
    </section>
  );
}

function ProcessingAndSource({ log }: Readonly<{ log: FlightLogDetail }>) {
  const validation = log.validationSummary;
  const issueCounts =
    typeof validation.issueCounts === 'object' && validation.issueCounts !== null
      ? validation.issueCounts
      : null;
  return (
    <section aria-labelledby="validation-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="validation-heading">
        Validation and source
      </h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-medium">Upload validation</h3>
          <dl className="mt-3 grid gap-2 text-sm">
            <Definition label="Schema" value={String(validation.schemaVersion ?? 'Unavailable')} />
            <Definition
              label="Validator"
              value={String(validation.validatorVersion ?? 'Unavailable')}
            />
            <Definition label="Rows" value={String(validation.rowCount ?? 'Unavailable')} />
            <Definition label="Warnings" value={String(validation.warningCount ?? 0)} />
          </dl>
          {issueCounts === null ? null : (
            <p className="mt-3 text-sm text-muted-foreground">
              Issues:{' '}
              {Object.keys(issueCounts).length === 0 ? 'None' : Object.keys(issueCounts).join(', ')}
            </p>
          )}
        </div>
        <div>
          <h3 className="font-medium">Source file</h3>
          {log.sourceFile === null ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No source file is associated with this manual entry.
            </p>
          ) : (
            <dl className="mt-3 grid gap-2 text-sm">
              <Definition label="Filename" value={log.sourceFile.filename} />
              <Definition
                label="Size"
                value={`${log.sourceFile.sizeBytes.toLocaleString()} bytes`}
              />
              <Definition label="Schema" value={log.sourceFile.schemaVersion} />
              <Definition label="Checksum" value={`${log.sourceFile.checksumPrefix}...`} />
              <Definition label="Uploaded" value={formatDate(log.sourceFile.uploadedAt)} />
            </dl>
          )}
          {log.processing === null ? null : (
            <p className="mt-3 text-sm text-muted-foreground">
              Processing version:{' '}
              {String(log.processing.summary.processingVersion ?? 'Unavailable')} - Rows normalized:{' '}
              {String(log.processing.summary.rowsNormalized ?? 'Unavailable')}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Definition({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

function MarkInvalidDialog({
  isPending,
  onCancel,
  onConfirm,
}: Readonly<{
  isPending: boolean;
  onCancel(): void;
  onConfirm(
    input: Readonly<{
      notes?: string;
      reasonCode: 'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE';
    }>,
  ): void;
}>) {
  const [reasonCode, setReasonCode] = useState<'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE'>(
    'USER_REPORTED_INACCURATE',
  );
  const [notes, setNotes] = useState('');
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus();
  }, []);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-foreground/20 p-4"
      role="alertdialog"
      aria-labelledby="invalid-log-title"
    >
      <section className="w-full max-w-md rounded-md border bg-card p-5 shadow-lg">
        <h2 className="text-lg font-semibold" id="invalid-log-title">
          Mark Flight Log invalid
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The data remains retained for audit, but it will not be eligible for official evaluation.
        </p>
        <label className="mt-4 block text-sm font-medium">
          Reason
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3"
            onChange={(event) => setReasonCode(event.target.value as typeof reasonCode)}
            value={reasonCode}
          >
            <option value="USER_REPORTED_INACCURATE">Reported inaccurate</option>
            <option value="MANUAL_DATA_DISPUTED">Manual data disputed</option>
          </select>
        </label>
        <label className="mt-4 block text-sm font-medium">
          Note (optional)
          <textarea
            className="mt-1 min-h-20 w-full rounded-md border bg-background p-3"
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </label>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            className={secondaryButtonClassName}
            disabled={isPending}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-destructive px-3 text-sm font-medium text-destructive-foreground disabled:opacity-60"
            disabled={isPending}
            onClick={() =>
              onConfirm({
                ...(notes.trim().length === 0 ? {} : { notes: notes.trim() }),
                reasonCode,
              })
            }
            ref={confirmRef}
            type="button"
          >
            {isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <FileWarning aria-hidden="true" className="size-4" />
            )}
            {isPending ? 'Marking...' : 'Mark invalid'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function FlightLogDetailPage({ id }: Readonly<{ id: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [invalidDialogOpen, setInvalidDialogOpen] = useState(false);
  const detailQuery = useQuery({
    queryKey: flightLogQueryKeys.detail(id),
    queryFn: () => getFlightLog(request, id),
    enabled: state.status === 'authenticated',
    refetchInterval: (query) => {
      const scanStatus = query.state.data?.securityScan?.status;
      if (scanStatus === 'QUARANTINED' || scanStatus === 'SCAN_QUEUED' || scanStatus === 'SCANNING')
        return 3_000;
      const status = query.state.data?.processing?.status;
      return status === 'QUEUED' || status === 'PROCESSING' || status === 'VALIDATED'
        ? 3_000
        : false;
    },
  });
  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: flightLogQueryKeys.detail(id), exact: true }),
      queryClient.invalidateQueries({ queryKey: flightLogQueryKeys.all }),
    ]);
  };
  const confirmMutation = useMutation({
    mutationFn: () => confirmFlightLog(request, id),
    onSuccess: invalidate,
  });
  const invalidMutation = useMutation({
    mutationFn: (
      input: Readonly<{
        notes?: string;
        reasonCode: 'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE';
      }>,
    ) => markFlightLogInvalid(request, id, input),
    onSuccess: async () => {
      setInvalidDialogOpen(false);
      await invalidate();
    },
  });
  if (detailQuery.isLoading) return <DetailSkeleton label="Loading Flight Log" />;
  if (detailQuery.isError)
    return (
      <QueryErrorState
        error={detailQuery.error}
        onRetry={() => void detailQuery.refetch()}
        resourceName="flight log"
      />
    );
  const log = detailQuery.data;
  if (log === undefined) return null;
  const canConfirm = log.readyForConfirmation && log.quality.status === 'INCOMPLETE';
  return (
    <section aria-labelledby="flight-log-title" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
            href="/flight-logs"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Flight Logs
          </Link>
          <h1 className="mt-3 text-2xl font-semibold" id="flight-log-title">
            {log.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <Link className="hover:underline" href={`/flight-plans/${log.flightPlan.id}`}>
              {log.flightPlan.name}
            </Link>{' '}
            - {log.sourceType === 'CSV_UPLOAD' ? 'CSV upload' : 'Manual entry'} - Created{' '}
            {formatDate(log.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={primaryButtonClassName}
            disabled={!canConfirm || confirmMutation.isPending}
            onClick={() => confirmMutation.mutate()}
            type="button"
          >
            {confirmMutation.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="size-4" />
            )}
            {confirmMutation.isPending ? 'Confirming...' : 'Confirm'}
          </button>
          <button
            className={secondaryButtonClassName}
            disabled={log.quality.status === 'INVALID' || invalidMutation.isPending}
            onClick={() => setInvalidDialogOpen(true)}
            type="button"
          >
            <ShieldAlert aria-hidden="true" className="size-4" />
            Mark invalid
          </button>
        </div>
      </div>
      {confirmMutation.isError ? (
        <FormError message={getFlightLogErrorMessage(confirmMutation.error, 'confirm')} />
      ) : null}
      {invalidMutation.isError ? (
        <FormError message={getFlightLogErrorMessage(invalidMutation.error, 'mark-invalid')} />
      ) : null}
      <SecurityScanSummary log={log} />
      <QualitySummary log={log} />
      <section aria-labelledby="metrics-heading" className="border-b py-6">
        <h2 className="text-lg font-semibold" id="metrics-heading">
          Predicted vs actual
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Percentage error is intentionally not defined when an actual value is zero.
        </p>
        <MetricTable metrics={log.metrics} />
      </section>
      <ActualSummary log={log} />
      <ReferenceSummary log={log} />
      <ProcessingAndSource log={log} />
      <section aria-labelledby="governance-heading" className="py-6">
        <h2 className="text-lg font-semibold" id="governance-heading">
          Governance
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Flight Logs support prediction-versus-actual review only. They do not automatically change
          battery formulas, Safety Rules, or any model. Invalid and incomplete logs are excluded
          from official evaluation.
        </p>
      </section>
      {invalidDialogOpen ? (
        <MarkInvalidDialog
          isPending={invalidMutation.isPending}
          onCancel={() => setInvalidDialogOpen(false)}
          onConfirm={(input) => invalidMutation.mutate(input)}
        />
      ) : null}
    </section>
  );
}

function FormError({ message }: Readonly<{ message: string }>) {
  return (
    <p className="mt-4 flex gap-2 text-sm text-destructive" role="alert">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}
