import { AlertTriangle, ShieldBan, X } from 'lucide-react';

import { StatusBadge } from '@web/components/status/status-badge';
import { getRestrictedZoneTypePresentation } from '@web/components/status/airspace-status-presentations';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { getFindingMessage, getFindingRecommendation } from '@web/content/vi/domain-messages';
import { getRestrictedZoneDataQualityLabel } from '@web/features/flight-plans/analysis-presentations';
import { formatUiDateTime } from '@web/lib/date-time';

import type { RestrictedZoneAnalysisZone } from '../api/analysis-api';

export function RouteMapLegend() {
  return (
    <details
      className="absolute left-3 top-3 z-10 max-w-64 border bg-background/95 p-2 text-xs"
      open
    >
      <summary className="cursor-pointer font-medium">Chú giải bản đồ</summary>
      <ul className="mt-2 space-y-2" aria-label="Chú giải khu vực hạn chế">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="border-2 border-dashed border-destructive px-1">
            |||
          </span>{' '}
          <StatusBadge presentation={getRestrictedZoneTypePresentation('PROHIBITED')} />
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="border border-dotted border-warning px-1">
            |||
          </span>{' '}
          <StatusBadge presentation={getRestrictedZoneTypePresentation('WARNING')} />
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="w-5 border-b-4 border-primary" /> Lộ trình
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="route-map-marker scale-75">
            H
          </span>{' '}
          Điểm xuất phát
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="weather-map-marker shrink-0 scale-75">
            {'\u2191'}
          </span>{' '}
          Mẫu thời tiết; nội dung cho biết hướng gió được báo cáo
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="battery-map-marker scale-75">
            B
          </span>{' '}
          Sự kiện dòng thời gian pin đã chọn
        </li>
      </ul>
    </details>
  );
}

type RestrictedZoneDetailsProps = Readonly<{
  findingKey: string | null;
  onClose(): void;
  scheduledAt: string | null;
  zone: RestrictedZoneAnalysisZone | undefined;
}>;

export function RestrictedZoneDetails({
  findingKey,
  onClose,
  scheduledAt,
  zone,
}: RestrictedZoneDetailsProps) {
  if (zone === undefined) return null;
  const finding = zone.findings.find((candidate) => candidate.key === findingKey);

  return (
    <aside
      aria-label="Chi tiết khu vực hạn chế"
      className="absolute bottom-3 left-3 z-10 max-h-[calc(100%-7rem)] max-w-sm overflow-y-auto border bg-background/95 p-3 text-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex gap-2 font-medium">
          {zone.type === 'PROHIBITED' ? (
            <ShieldBan aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : (
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          )}
          {zone.name}
        </p>
        <button
          aria-label="Đóng chi tiết khu vực hạn chế"
          className="inline-flex size-11 items-center justify-center border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <StatusBadge presentation={getRestrictedZoneTypePresentation(zone.type)} />
        <StatusBadge presentation={getSeverityPresentation(zone.severity)} />
      </div>
      <p className="mt-1 text-muted-foreground">
        Nguồn: {zone.source.name} v{zone.source.version}; có hiệu lực từ{' '}
        {formatUiDateTime(zone.validity.from)}
        {zone.validity.until === null ? '.' : ` đến ${formatUiDateTime(zone.validity.until)}.`}
      </p>
      <p className="mt-1 text-muted-foreground">
        Dự kiến vào{' '}
        {scheduledAt === null ? 'thời gian bay đã phân tích' : formatUiDateTime(scheduledAt)}. Lấy
        lúc {formatUiDateTime(zone.freshness.fetchedAt)}; chất lượng dữ liệu:{' '}
        {getRestrictedZoneDataQualityLabel(zone.dataQuality)}.
      </p>
      {zone.source.reference === null ? null : (
        <p className="mt-1 text-muted-foreground">Tham chiếu nguồn: {zone.source.reference}</p>
      )}
      {finding === undefined ? null : (
        <div className="mt-3 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              presentation={getSeverityPresentation(
                finding.isBlocker ? 'BLOCKING' : finding.severity,
              )}
            />
            <p>{getFindingMessage(finding.code, finding.code)}</p>
          </div>
          <p className="mt-1 text-muted-foreground">
            {finding.relationship === 'INTERSECTION' ? 'Giao cắt lộ trình' : 'Khoảng cách gần'}
            {finding.distanceMeters === null ? '' : `, ${finding.distanceMeters.toFixed(1)} m`}.
          </p>
          <p className="mt-1 text-muted-foreground">
            {finding.segment?.isReturnHome
              ? 'Quay về điểm xuất phát'
              : finding.segment === null
                ? 'Không có bối cảnh lộ trình'
                : `Chặng ${finding.segment.index + 1}`}
          </p>
          {finding.recommendation === null ? null : (
            <p className="mt-1">{getFindingRecommendation(finding.code, finding.recommendation)}</p>
          )}
        </div>
      )}
    </aside>
  );
}
