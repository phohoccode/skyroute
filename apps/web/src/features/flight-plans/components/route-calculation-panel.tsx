import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';

import type { RouteCalculation } from '../types';
import { getRouteDiagnosticMessage } from '@web/content/vi/domain-messages';

type RouteCalculationPanelProps = Readonly<{
  calculation: RouteCalculation | undefined;
  error: string | undefined;
  isLoading: boolean;
  isOutdated: boolean;
  onRetry(): void;
}>;

const retryButtonClassName =
  'motion-action inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function formatDistance(value: number): string {
  return value >= 1_000 ? `${(value / 1_000).toFixed(2)} km` : `${value.toFixed(0)} m`;
}

function formatDuration(value: number): string {
  const rounded = Math.round(value);
  const hours = Math.floor(rounded / 3_600);
  const minutes = Math.floor((rounded % 3_600) / 60);
  const seconds = rounded % 60;

  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  if (minutes > 0) return `${minutes} phút ${seconds} giây`;
  return `${seconds} giây`;
}

function eventLabel(event: RouteCalculation['timeline'][number]): string {
  switch (event.eventType) {
    case 'MISSION_START':
      return 'Bắt đầu nhiệm vụ';
    case 'RETURN_HOME':
      return 'Quay về';
    case 'WAYPOINT_ARRIVAL':
      return `Đến điểm hành trình ${event.point.order}`;
    case 'WAYPOINT_DEPARTURE':
      return `Rời điểm hành trình ${event.point.order}`;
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
        Kết quả tính lộ trình đã lỗi thời cho đến khi lưu thay đổi cục bộ.
      </p>
    );
  }
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Đang tính lộ trình đã lưu...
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
          Thử tính lại
        </button>
      </div>
    );
  }
  if (calculation === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        Hãy lưu lộ trình hoàn chỉnh để tính quãng đường, thời gian di chuyển, bay treo và quay về.
      </p>
    );
  }

  const metrics: readonly Readonly<{ label: string; value: string }>[] = [
    { label: 'Tổng quãng đường', value: formatDistance(calculation.kpis.totalDistanceMeters) },
    {
      label: 'Tổng thời gian ước tính',
      value: formatDuration(calculation.kpis.totalMissionSeconds),
    },
    { label: 'Thời gian di chuyển', value: formatDuration(calculation.kpis.totalTravelSeconds) },
    { label: 'Thời gian bay treo', value: formatDuration(calculation.kpis.totalHoverSeconds) },
    { label: 'Thời gian quay về', value: formatDuration(calculation.kpis.returnTravelSeconds) },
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
        Phiên bản tính toán {calculation.calculationVersion}. Tốc độ quay về:{' '}
        {calculation.kpis.returnSpeedMps} m/s từ điểm hành trình cuối. Thời gian dự phòng chưa được
        áp dụng trong phép tính MVP này.
      </p>
      {calculation.diagnostics.length === 0 ? null : (
        <ul className="space-y-2 border border-warning p-3 text-sm" aria-label="Chẩn đoán lộ trình">
          {calculation.diagnostics.map((diagnostic) => (
            <li
              className="flex gap-2"
              key={`${diagnostic.code}-${diagnostic.segmentIndices.join('-')}`}
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{getRouteDiagnosticMessage(diagnostic.code)}</span>
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="route-timeline-heading">
        <h4 className="text-sm font-semibold" id="route-timeline-heading">
          Dòng thời gian lộ trình
        </h4>
        <ol className="mt-3 space-y-2 border-l pl-4 text-sm">
          {calculation.timeline.map((event, index) => (
            <li key={`${event.eventType}-${event.point.order}-${index}`}>
              <p className="font-medium">{eventLabel(event)}</p>
              <p className="text-muted-foreground">
                {formatDuration(event.arrivalElapsedSeconds)} đã trôi qua, tổng quãng đường{' '}
                {formatDistance(event.cumulativeDistanceMeters)}
                {event.hoverSeconds > 0 ? `, bay treo ${formatDuration(event.hoverSeconds)}` : ''}.
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
