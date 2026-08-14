'use client';

import { AlertTriangle, BatteryCharging, MapPin, RefreshCw } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';

import type { BatteryAnalysis } from '../api/analysis-api';
import {
  getBatteryAssumption,
  getBatteryFactorLabel,
  getFindingMessage,
  getFindingRecommendation,
} from '@web/content/vi/domain-messages';
import { getStatusLabel } from '@web/content/vi/common';

type BatteryResultsProps = Readonly<{
  analysis: BatteryAnalysis | undefined;
  error: boolean;
  isLoading: boolean;
  isPreviousResult: boolean;
  isRouteDirty: boolean;
  isRunning: boolean;
  onRetry(): void;
  onEditBatterySettings(): void;
  onSelectTimelinePoint(timelineKey: string): void;
  previousAnalysis: BatteryAnalysis | undefined;
  selectedTimelineKey: string | null;
}>;

type TimelinePoint = BatteryAnalysis['timeline'][number];

const reasonLabels: Readonly<Record<string, string>> = {
  BATTERY_BASIS_UNAVAILABLE: 'Drone đã chọn không có thời gian bay danh định phù hợp để tính toán.',
  BATTERY_NOMINAL_FLIGHT_TIME_UNAVAILABLE:
    'Không có thời gian bay danh định nên không thể tạo ước tính.',
  BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY:
    'Ước tính mức cao tiêu thụ nhiều hơn dung lượng pin khả dụng.',
  BATTERY_RETURN_RESERVE_NOT_MET: 'Ước tính quay về không đạt mức dự phòng đã cấu hình.',
  CLIMB_DATA_UNAVAILABLE: 'Dữ liệu leo cao của lộ trình chưa đầy đủ.',
  FACTOR_CAP_APPLIED: 'Một hoặc nhiều hệ số ước tính đã đạt giới hạn cho phép.',
  PAYLOAD_UNKNOWN: 'Không có dữ liệu tải trọng và hệ thống không tự giả định.',
  TEMPERATURE_DATA_PARTIAL: 'Dữ liệu nhiệt độ chỉ bao phủ một phần.',
  WEATHER_DATA_PARTIAL: 'Dữ liệu thời tiết chỉ bao phủ một phần.',
  WEATHER_DATA_STALE: 'Dữ liệu thời tiết đã cũ.',
};

function percentage(value: number | null): string {
  return value === null ? 'Không có dữ liệu' : `${value.toFixed(1)}%`;
}

function milliampHours(value: number | null): string {
  return value === null ? 'Không có dữ liệu' : `${value.toFixed(0)} mAh`;
}

function duration(seconds: number): string {
  const wholeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return minutes === 0 ? `${remainder} giây` : `${minutes} phút ${remainder} giây`;
}

function distance(meters: number): string {
  return meters >= 1_000 ? `${(meters / 1_000).toFixed(2)} km` : `${meters.toFixed(0)} m`;
}

function eventLabel(point: TimelinePoint): string {
  if (point.eventType === 'MISSION_START') return 'Bắt đầu nhiệm vụ';
  if (point.eventType === 'WAYPOINT_ARRIVAL')
    return `Đến điểm hành trình ${point.waypointOrder ?? ''}`;
  if (point.eventType === 'WAYPOINT_HOVER_COMPLETE')
    return `Hoàn tất bay treo tại điểm hành trình ${point.waypointOrder ?? ''}`;
  if (point.eventType === 'RETURN_HOME_START') return 'Bắt đầu quay về';
  if (point.eventType === 'RETURN_HOME_COMPLETE') return 'Hoàn tất quay về';
  if (point.eventType === 'MISSION_COMPLETE') return 'Hoàn thành nhiệm vụ';
  return 'Sự kiện lộ trình';
}

function routeIdentity(point: TimelinePoint): string {
  if (point.segmentType === 'RETURN_HOME') return 'Chặng quay về';
  if (point.waypointType === 'HOME') return 'Điểm xuất phát';
  if (point.waypointOrder !== null) return `Điểm hành trình ${point.waypointOrder}`;
  if (point.segmentIndex !== null) return `Chặng ${point.segmentIndex + 1}`;
  return 'Sự kiện lộ trình';
}

function findingLabel(code: string): string {
  return reasonLabels[code] ?? 'Cần xem xét giới hạn mô hình pin hoặc điều kiện lộ trình.';
}

function confidenceLabel(
  level: NonNullable<BatteryAnalysis['estimate']>['confidence']['level'],
): string {
  if (level === 'HIGH') return 'Mức tin cậy cao';
  if (level === 'MEDIUM') return 'Mức tin cậy trung bình';
  if (level === 'LOW') return 'Mức tin cậy thấp';
  return 'Chưa có mức tin cậy';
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
  const [focusedTimelineKey, setFocusedTimelineKey] = useState<string | null>(null);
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
          aria-label="Phần trăm pin còn lại theo thời gian nhiệm vụ đã trôi qua"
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
            Dự phòng {percentage(estimate.reserve.thresholdPercent)}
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
            const selected =
              point.timelineKey === selectedTimelineKey || point.timelineKey === focusedTimelineKey;
            const breach = breachKeys.has(point.timelineKey);
            return (
              <circle
                aria-label={`${eventLabel(point)} tại ${duration(point.cumulativeElapsedSeconds)}. Dự kiến còn ${percentage(point.expectedRemainingPercent)}.`}
                cx={x(point)}
                cy={y(point.expectedRemainingPercent)}
                fill={breach ? '#b91c1c' : selected ? '#0f172a' : '#ffffff'}
                key={point.timelineKey}
                onBlur={() => setFocusedTimelineKey(null)}
                onClick={() => onSelect(point.timelineKey)}
                onFocus={() => setFocusedTimelineKey(point.timelineKey)}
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
            Thời gian nhiệm vụ đã trôi qua
          </text>
          <text
            fill="currentColor"
            fontSize="11"
            textAnchor="middle"
            transform={`translate(14 ${height / 2}) rotate(-90)`}
          >
            Pin còn lại (%)
          </text>
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Ước tính thấp</span>
        <span>Ước tính kỳ vọng</span>
        <span>Ước tính cao</span>
        <span>Đường nét đứt: mức dự phòng đã cấu hình</span>
        <span>Điểm đánh dấu: sự kiện lộ trình; dấu đỏ: ngưỡng bị vi phạm</span>
      </div>
      <p className="text-xs text-muted-foreground" id="battery-timeline-description">
        Sự kiện bay treo không làm đổi quãng đường nhưng làm tăng thời gian. Các giá trị là ước tính
        mô hình, không bảo đảm chuyến bay an toàn.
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
          <dt className="text-muted-foreground">Đã trôi qua</dt>
          <dd>{duration(point.cumulativeElapsedSeconds)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Quãng đường lộ trình</dt>
          <dd>{distance(point.cumulativeDistanceMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Mức còn lại thấp / kỳ vọng / cao</dt>
          <dd>
            {percentage(point.lowerRemainingPercent)} / {percentage(point.expectedRemainingPercent)}{' '}
            / {percentage(point.upperRemainingPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Mức tiêu thụ kỳ vọng / cao</dt>
          <dd>
            {percentage(point.expectedCumulativeConsumptionPercent)} /{' '}
            {percentage(point.upperCumulativeConsumptionPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Biên dự phòng kỳ vọng / cao</dt>
          <dd>
            {percentage(point.expectedReserveMarginPercent)} /{' '}
            {percentage(point.upperReserveMarginPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Dung lượng còn lại kỳ vọng / cao</dt>
          <dd>
            {milliampHours(point.expectedRemainingMilliampHours)} /{' '}
            {milliampHours(point.upperRemainingMilliampHours)}
          </dd>
        </div>
      </dl>
      <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer font-medium">Giả định và lý do của mô hình</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {estimate.assumptions.map((assumption) => (
            <li key={assumption}>{getBatteryAssumption(assumption)}</li>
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
      <summary className="cursor-pointer font-medium">Hệ số và giả định</summary>
      <ul className="mt-3 space-y-2 text-sm">
        {factors.map(([name, value]) => {
          const record =
            typeof value === 'object' && value !== null
              ? (value as Readonly<Record<string, unknown>>)
              : null;
          const status =
            typeof record?.status === 'string'
              ? getStatusLabel(record.status.toUpperCase()).toLocaleLowerCase('vi-VN')
              : 'đã bao gồm';
          const assumptions = Array.isArray(record?.assumptions)
            ? record.assumptions.filter((item): item is string => typeof item === 'string')
            : [];
          return (
            <li key={name}>
              <span className="font-medium">{getBatteryFactorLabel(name)}:</span> {status}
              {assumptions.length > 0
                ? ` - ${assumptions.map(getBatteryAssumption).join(' ')}`
                : ''}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        Công thức {estimate.formulaVersion}; cấu hình hệ số {estimate.factorConfigVersion}; phân bố{' '}
        {estimate.distributionStrategyVersion}.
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
  onEditBatterySettings,
  onSelectTimelinePoint,
  previousAnalysis,
  selectedTimelineKey,
}: BatteryResultsProps) {
  const visibleAnalysis = analysis ?? previousAnalysis;
  if (isLoading && visibleAnalysis === undefined) {
    return (
      <div aria-label="Đang tải ước tính pin" className="space-y-3" role="status">
        <div className="h-32 animate-pulse border bg-muted" />
        <div className="h-52 animate-pulse border bg-muted" />
      </div>
    );
  }
  if (error && visibleAnalysis === undefined) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p>Chi tiết pin hiện không khả dụng. Hãy thử lại trước khi dùng ước tính này.</p>
        <button
          className="inline-flex min-h-11 items-center gap-2 border px-3 text-sm font-medium"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Thử tải lại chi tiết pin
        </button>
      </div>
    );
  }
  if (visibleAnalysis === undefined) {
    return isRunning ? (
      <p className="text-sm text-muted-foreground">
        Ước tính pin sẽ xuất hiện khi phân tích đến giai đoạn pin.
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
              Pin
            </h3>
            <p className="text-sm text-muted-foreground">Phân tích này không có ước tính pin.</p>
          </div>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibleAnalysis.findings.map((finding) => (
            <li key={finding.code}>{getFindingMessage(finding.code, finding.message)}</li>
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
  const reserveCapacityAvailable =
    estimate.usableCapacityMilliampHours === null
      ? null
      : estimate.usableCapacityMilliampHours * (1 - estimate.reserve.thresholdPercent / 100);
  const upperRequiredCapacity =
    estimate.usableCapacityMilliampHours === null ||
    estimate.scenarios.upper.consumptionPercent === null
      ? null
      : estimate.usableCapacityMilliampHours * (estimate.scenarios.upper.consumptionPercent / 100);
  const reserveCapacityShortfall =
    reserveCapacityAvailable === null || upperRequiredCapacity === null
      ? null
      : Math.max(0, upperRequiredCapacity - reserveCapacityAvailable);

  return (
    <section aria-labelledby="battery-heading" className="space-y-4">
      <div className="flex items-start gap-2">
        <BatteryCharging aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div>
          <h3 className="font-semibold" id="battery-heading">
            Pin
          </h3>
          <p className="text-sm text-muted-foreground">
            Ước tính thấp, kỳ vọng và cao cho lộ trình đã lưu.
          </p>
        </div>
      </div>
      {isPreviousResult ? (
        <p className="border p-3 text-sm" role="status">
          Đang hiển thị kết quả pin trước đó trong khi phân tích mới chạy.
        </p>
      ) : null}
      {isRouteDirty || visibleAnalysis.outdated ? (
        <p className="border border-warning p-3 text-sm" role="status">
          Ước tính pin này thuộc lộ trình cũ. Hãy lưu và phân tích lại trước khi sử dụng.
        </p>
      ) : null}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Mức tiêu thụ kỳ vọng / cao</dt>
          <dd>
            {percentage(estimate.scenarios.expected.consumptionPercent)} /{' '}
            {percentage(estimate.scenarios.upper.consumptionPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Pin còn lại khi quay về, mức kỳ vọng / cao</dt>
          <dd>
            {percentage(estimate.scenarios.expected.finalRemainingPercent)} /{' '}
            {percentage(estimate.scenarios.upper.finalRemainingPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Mức dự phòng đã cấu hình</dt>
          <dd>{percentage(estimate.reserve.thresholdPercent)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Biên dự phòng kỳ vọng / cao</dt>
          <dd>
            {percentage(estimate.reserve.expectedMarginPercent)} /{' '}
            {percentage(estimate.reserve.upperMarginPercent)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Thời gian bay / dung lượng khả dụng</dt>
          <dd>
            {estimate.usableFlightTimeSeconds === null
              ? 'Không có dữ liệu'
              : duration(estimate.usableFlightTimeSeconds)}{' '}
            / {milliampHours(estimate.usableCapacityMilliampHours)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Vấn đề chặn về pin</dt>
          <dd>{blockers.length}</dd>
        </div>
      </dl>
      {estimate.reserve.upperPasses === false ? (
        <section
          aria-labelledby="battery-reserve-blocker-heading"
          className="space-y-3 border border-destructive p-4"
        >
          <div>
            <h4 className="font-semibold" id="battery-reserve-blocker-heading">
              Pin không đủ cho lộ trình với mức dự phòng đã chọn
            </h4>
            <p className="mt-1 text-sm text-muted-foreground">
              Mức dự phòng {percentage(estimate.reserve.thresholdPercent)} chỉ cho phép dùng khoảng{' '}
              {percentage(100 - estimate.reserve.thresholdPercent)} dung lượng pin hiệu dụng cho
              toàn bộ lộ trình, bao gồm chặng quay về.
            </p>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Dung lượng được phép dùng</dt>
              <dd>{milliampHours(reserveCapacityAvailable)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ước tính mức cao cần dùng</dt>
              <dd>{milliampHours(upperRequiredCapacity)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Phần còn thiếu</dt>
              <dd>{milliampHours(reserveCapacityShortfall)}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted-foreground">
            Giảm tỷ lệ dự phòng, rút ngắn lộ trình hoặc thời gian bay treo, hoặc chọn pin phù hợp
            hơn rồi lưu và phân tích lại.
          </p>
          <button
            className="inline-flex min-h-11 items-center border px-3 text-sm font-medium"
            onClick={onEditBatterySettings}
            type="button"
          >
            Chỉnh pin và tỷ lệ dự phòng
          </button>
        </section>
      ) : null}
      <section className="border p-3" aria-labelledby="battery-confidence-heading">
        <h4 className="font-semibold" id="battery-confidence-heading">
          {confidenceLabel(estimate.confidence.level)}
        </h4>
        <p className="mt-1 text-sm">
          Điểm:{' '}
          {estimate.confidence.score === null
            ? 'Không có dữ liệu'
            : `${estimate.confidence.score}/100`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Mức tin cậy mô tả chất lượng dữ liệu dùng để ước tính, không phải xác suất chuyến bay an
          toàn. Ước tính có mức tin cậy cao vẫn có thể cho thấy pin không đủ.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {estimate.confidence.reasons.map((reason) => (
            <li key={reason}>{findingLabel(reason)}</li>
          ))}
        </ul>
      </section>
      <TimelineChart
        analysis={visibleAnalysis}
        onSelect={onSelectTimelinePoint}
        selectedTimelineKey={selectedPoint?.timelineKey ?? null}
      />
      {returnHomePoint === undefined ? null : (
        <p className="border-l-4 border-primary pl-3 text-sm">
          <span className="font-medium">Quay về:</span> bắt đầu tại{' '}
          {duration(returnHomePoint.cumulativeElapsedSeconds)} với mức pin kỳ vọng còn lại{' '}
          {percentage(returnHomePoint.expectedRemainingPercent)}.
        </p>
      )}
      {selectedPoint === undefined ? null : (
        <TimelineDetail analysis={visibleAnalysis} point={selectedPoint} />
      )}
      <section aria-labelledby="battery-timeline-table-heading" className="space-y-2">
        <h4 className="font-semibold" id="battery-timeline-table-heading">
          Chi tiết dòng thời gian hỗ trợ truy cập
        </h4>
        <div className="max-h-72 overflow-auto border">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="p-2">Sự kiện</th>
                <th className="p-2">Lộ trình</th>
                <th className="p-2">Đã trôi qua</th>
                <th className="p-2">Mức còn lại kỳ vọng / cao</th>
                <th className="p-2">Biên dự phòng kỳ vọng / cao</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Bản đồ</th>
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
                        ? 'Vi phạm được ghi nhận'
                        : point.segmentType === 'RETURN_HOME'
                          ? 'Quay về'
                          : 'Ước tính'}
                    </td>
                    <td className="p-2">
                      <button
                        aria-label={`Tập trung ${eventLabel(point)} trên bản đồ`}
                        className="motion-action inline-flex size-11 items-center justify-center rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          Phát hiện về pin
        </h4>
        {visibleAnalysis.findings.length === 0 ? (
          <p className="border p-3 text-sm">Ước tính này không tạo vấn đề chặn về pin.</p>
        ) : (
          visibleAnalysis.findings.map((finding) => (
            <article
              className="border p-3 text-sm"
              key={`${finding.code}-${finding.timelineKey ?? 'summary'}`}
            >
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {getFindingMessage(finding.code, finding.message)}
              </p>
              <p className="mt-1 text-muted-foreground">{findingLabel(finding.code)}</p>
              {finding.recommendation === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  {getFindingRecommendation(finding.code, finding.recommendation)}
                </p>
              )}
              {finding.timelineKey === null ? null : (
                <button
                  className="mt-2 inline-flex min-h-11 items-center gap-2 border px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onSelectTimelinePoint(finding.timelineKey as string)}
                  type="button"
                >
                  <MapPin aria-hidden="true" className="size-4" />
                  Tập trung dòng thời gian và bản đồ
                </button>
              )}
            </article>
          ))
        )}
      </section>
      <FactorDetails estimate={estimate} />
      <p className="border p-3 text-xs text-muted-foreground">
        Ước tính pin chỉ hỗ trợ lập kế hoạch dựa trên lộ trình đã lưu và dữ liệu hiện có. Kết quả
        không bảo đảm vận hành an toàn, mức dự phòng hoặc hiệu năng drone.
      </p>
    </section>
  );
}
