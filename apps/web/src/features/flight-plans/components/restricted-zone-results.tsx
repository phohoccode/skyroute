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
import { StatusBadge } from '@web/components/status/status-badge';
import { getRestrictedZoneTypePresentation } from '@web/components/status/airspace-status-presentations';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { getFreshnessStatusPresentation } from '@web/components/status/data-status-presentations';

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
  return distanceMeters === null
    ? 'Không có dữ liệu khoảng cách'
    : `${distanceMeters.toFixed(1)} m`;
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
      ? 'Không có bối cảnh lộ trình'
      : finding.segment.isReturnHome
        ? `Chặng quay về ${finding.segment.index + 1}`
        : `Chặng ${finding.segment.index + 1}: điểm hành trình ${finding.segment.fromWaypointOrder} đến ${finding.segment.toWaypointOrder}`;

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
      <span className="flex flex-wrap items-center gap-2 font-medium">
        {finding.isBlocker ? (
          <ShieldBan aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        ) : (
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        )}
        <StatusBadge
          presentation={getSeverityPresentation(finding.isBlocker ? 'BLOCKING' : finding.severity)}
        />
        {finding.isBlocker ? 'Giao cắt lộ trình bị chặn' : 'Phát hiện cần xem xét'}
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
    return (
      <p className="text-sm text-warning">Hãy lưu thay đổi lộ trình trước khi xem phân tích này.</p>
    );
  }
  if (isOutdated) {
    return (
      <p className="text-sm text-warning">
        Kết quả khu vực này đã lỗi thời so với lộ trình hiện tại.
      </p>
    );
  }
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Đang tải phát hiện về khu vực hạn chế.
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p className="flex gap-2 text-sm">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Chi tiết khu vực hạn chế không khả dụng. Hãy thử lại trước khi dùng kết quả này.
        </p>
        <button
          className="inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Thử tải lại chi tiết khu vực
        </button>
      </div>
    );
  }
  if (analysis === undefined) return null;
  if (analysis.provider.state === 'NOT_RUN') {
    return (
      <p className="text-sm text-muted-foreground">
        Phân tích này chưa chạy kiểm tra khu vực hạn chế.
      </p>
    );
  }
  if (analysis.provider.state === 'UNAVAILABLE') {
    return <p className="text-sm text-warning">Phân tích này không có kết quả khu vực hạn chế.</p>;
  }
  if (analysis.zones.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Không có phát hiện về khu vực hạn chế trên lộ trình đã phân tích. Hãy kiểm tra yêu cầu địa
        phương hiện hành trước chuyến bay.
      </p>
    );
  }

  return (
    <section aria-label="Phát hiện về khu vực hạn chế" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <MapPinned aria-hidden="true" className="size-4" />
        <span>Dữ liệu khu vực hạn chế so với thời gian bay dự kiến:</span>
        <StatusBadge presentation={getFreshnessStatusPresentation(analysis.provider.freshness)} />
      </div>
      {analysis.zones.map((zone) => (
        <div className="space-y-2 border p-3" key={zone.id}>
          <p className="font-medium">{zone.name}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge presentation={getRestrictedZoneTypePresentation(zone.type)} />
            <span>
              {zone.source.name} v{zone.source.version}
            </span>
          </div>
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
