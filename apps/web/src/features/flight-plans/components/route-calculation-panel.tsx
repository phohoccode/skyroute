import {
  AlertTriangle,
  CircleDot,
  House,
  Info,
  LoaderCircle,
  MapPin,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';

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
  'motion-action inline-flex min-h-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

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

function TimelineIcon({
  eventType,
}: Readonly<{ eventType: RouteCalculation['timeline'][number]['eventType'] }>) {
  const iconClassName = 'size-4';

  switch (eventType) {
    case 'MISSION_START':
      return <House aria-hidden="true" className={iconClassName} />;
    case 'RETURN_HOME':
      return <RotateCcw aria-hidden="true" className={iconClassName} />;
    case 'WAYPOINT_ARRIVAL':
      return <MapPin aria-hidden="true" className={iconClassName} />;
    case 'WAYPOINT_DEPARTURE':
      return <CircleDot aria-hidden="true" className={iconClassName} />;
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
      <section aria-labelledby="route-overview-heading" className="space-y-4">
        <h4 className="text-lg font-semibold" id="route-overview-heading">
          Tổng quan lộ trình
        </h4>
        <p className="rounded-md border border-warning p-4 text-sm" role="status">
          Kết quả tính lộ trình đã lỗi thời cho đến khi lưu thay đổi cục bộ.
        </p>
      </section>
    );
  }
  if (isLoading) {
    return (
      <section aria-labelledby="route-overview-heading" className="space-y-4">
        <h4 className="text-lg font-semibold" id="route-overview-heading">
          Tổng quan lộ trình
        </h4>
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          Đang tính lộ trình đã lưu...
        </p>
      </section>
    );
  }
  if (error !== undefined) {
    return (
      <section aria-labelledby="route-overview-heading" className="space-y-4">
        <h4 className="text-lg font-semibold" id="route-overview-heading">
          Tổng quan lộ trình
        </h4>
        <div className="space-y-3 rounded-md border border-destructive p-4" role="alert">
          <p className="flex gap-2 text-sm text-destructive">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
          <button className={retryButtonClassName} onClick={onRetry} type="button">
            <RefreshCw aria-hidden="true" className="size-4" />
            Thử tính lại
          </button>
        </div>
      </section>
    );
  }
  if (calculation === undefined) {
    return (
      <section aria-labelledby="route-overview-heading" className="space-y-4">
        <h4 className="text-lg font-semibold" id="route-overview-heading">
          Tổng quan lộ trình
        </h4>
        <p className="text-sm text-muted-foreground">
          Hãy lưu lộ trình hoàn chỉnh để tính quãng đường, thời gian di chuyển, bay treo và quay về.
        </p>
      </section>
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
    <section aria-labelledby="route-overview-heading" className="min-w-0 space-y-8">
      <div>
        <h4 className="text-lg font-semibold" id="route-overview-heading">
          Tổng quan lộ trình
        </h4>
        <p className="mt-1 text-sm text-muted-foreground">
          Các chỉ số được tính từ lộ trình đã lưu và phiên bản hiện tại của kế hoạch.
        </p>
      </div>
      <dl aria-label="Chỉ số lộ trình" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map((metric) => (
          <div className="min-w-0 rounded-md border bg-muted/20 p-4" key={metric.label}>
            <dt className="text-sm text-muted-foreground">{metric.label}</dt>
            <dd className="mt-2 text-xl font-semibold tabular-nums">{metric.value}</dd>
          </div>
        ))}
      </dl>
      {calculation.diagnostics.length === 0 ? null : (
        <ul
          aria-label="Chẩn đoán lộ trình"
          className="space-y-2 rounded-md border border-warning bg-warning/5 p-4 text-sm"
        >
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
      <section aria-labelledby="route-timeline-heading" className="min-w-0">
        <h5 className="text-lg font-semibold" id="route-timeline-heading">
          Dòng thời gian lộ trình
        </h5>
        <p className="mt-1 text-sm text-muted-foreground">
          Các mốc được sắp theo thứ tự thực hiện từ lúc bắt đầu đến khi quay về.
        </p>
        <ol aria-label="Các mốc lộ trình" className="mt-5">
          {calculation.timeline.map((event, index) => (
            <li
              className="relative grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] gap-3 pb-6 last:pb-0 before:absolute before:left-[0.9375rem] before:top-8 before:h-[calc(100%-1rem)] before:w-px before:bg-border last:before:hidden"
              key={`${event.eventType}-${event.point.order}-${index}`}
            >
              <span className="relative z-10 flex size-8 items-center justify-center rounded-full border bg-background text-foreground">
                <TimelineIcon eventType={event.eventType} />
              </span>
              <div className="min-w-0 pt-1">
                <p className="font-medium">{eventLabel(event)}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="tabular-nums">
                    {formatDuration(event.arrivalElapsedSeconds)} đã trôi qua
                  </span>{' '}
                  ·{' '}
                  <span className="tabular-nums">
                    {formatDistance(event.cumulativeDistanceMeters)}
                  </span>
                  {event.hoverSeconds > 0 ? (
                    <span> · Bay treo {formatDuration(event.hoverSeconds)}</span>
                  ) : null}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <aside
        aria-label="Thông tin phép tính"
        className="flex items-start gap-3 rounded-md bg-muted/50 p-4 text-sm"
      >
        <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h5 className="font-medium">Thông tin phép tính</h5>
          <p className="mt-1 text-muted-foreground">
            Phiên bản {calculation.calculationVersion}. Tốc độ quay về:{' '}
            {calculation.kpis.returnSpeedMps} m/s từ điểm hành trình cuối. Thời gian dự phòng chưa
            được áp dụng trong phép tính MVP hiện tại.
          </p>
        </div>
      </aside>
    </section>
  );
}
