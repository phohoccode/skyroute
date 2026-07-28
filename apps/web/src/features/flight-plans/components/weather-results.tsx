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
import { getStatusLabel } from '@web/content/vi/common';
import { getFindingMessage, getFindingRecommendation } from '@web/content/vi/domain-messages';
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
  if (analysis.provider.state === 'NOT_RUN') return 'Phân tích này chưa thu thập thời tiết.';
  if (analysis.provider.state === 'UNAVAILABLE' || analysis.provider.status === 'FAILED') {
    return 'Phân tích này không có kết quả thời tiết. Kết quả lộ trình và khu vực hạn chế vẫn khả dụng.';
  }
  if (analysis.provider.status === 'PARTIAL') {
    return 'Kết quả thời tiết chưa đầy đủ. Hãy xem các mẫu lộ trình không khả dụng và đã cũ trước khi dùng kết quả.';
  }
  return 'Dữ liệu dự báo thời tiết đã được thu thập cho lộ trình đã lưu.';
}

function statusText(sample: WeatherAnalysis['samples'][number]): string {
  if (sample.status === 'STALE_FALLBACK') return 'Dữ liệu cache đã cũ';
  if (sample.status === 'UNSUPPORTED') return 'Không có thời điểm dự báo';
  if (sample.status === 'FAILED') return 'Mẫu thời tiết không khả dụng';
  if (sample.status === 'MISSING_FIELDS') return 'Một số trường thời tiết không khả dụng';
  return 'Dữ liệu dự báo mới';
}

function findingLabel(finding: WeatherAnalysis['findings'][number]): string {
  if (finding.isBlocker) return 'Vấn đề chặn';
  return finding.severity === 'WARNING' ? 'Cảnh báo' : 'Thông tin';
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
          Tập trung bản đồ
        </button>
      </div>
      <dl className="mt-3 grid gap-x-3 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Gió duy trì</dt>
          <dd>{formatNumber(sample.windSpeedMetersPerSecond, 'm/s')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Gió giật</dt>
          <dd>{formatNumber(sample.windGustMetersPerSecond, 'm/s')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Hướng gió</dt>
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
                ? 'Không có hướng'
                : `${sample.windDirectionDegrees.toFixed(0)} độ ${compassLabel}`}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Nhiệt độ</dt>
          <dd>{formatNumber(sample.temperatureCelsius, 'độ C')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Lượng mưa</dt>
          <dd>{formatNumber(sample.precipitationAmountMillimeters, 'mm')}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Xác suất mưa</dt>
          <dd>{formatNumber(sample.precipitationProbabilityPercent, '%', 0)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Tầm nhìn</dt>
          <dd>{formatVisibility(sample.visibilityMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Điều kiện</dt>
          <dd>{sample.condition ?? 'Không có dữ liệu'}</dd>
        </div>
      </dl>
      <dl className="mt-3 space-y-1 border-t pt-3 text-xs text-muted-foreground">
        <div>
          <dt className="inline">Thời điểm nhiệm vụ: </dt>
          <dd className="inline">{formatTimestamp(sample.targetAt)}</dd>
        </div>
        <div>
          <dt className="inline">Bản ghi dự báo: </dt>
          <dd className="inline">{formatTimestamp(sample.forecastAt)}</dd>
        </div>
        <div>
          <dt className="inline">Lấy lúc: </dt>
          <dd className="inline">{formatTimestamp(sample.fetchedAt)}</dd>
        </div>
        <div>
          <dt className="inline">Dữ liệu mới đến: </dt>
          <dd className="inline">{formatTimestamp(sample.expiresAt)}</dd>
        </div>
        {sample.freshness === 'STALE_FALLBACK' ? (
          <div>
            <dt className="inline">Độ cũ: </dt>
            <dd className="inline">
              {sample.staleAgeSeconds === null
                ? 'Không có dữ liệu'
                : `${sample.staleAgeSeconds} giây`}
            </dd>
          </div>
        ) : null}
      </dl>
      {sample.failureCode === null ? null : (
        <p className="mt-3 text-sm text-warning" role="status">
          Không thể thu thập dự báo cho mẫu này. Hãy điều chỉnh thời gian dự kiến hoặc làm mới gần
          giờ khởi hành hơn.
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
                {findingLabel(finding)}: {getFindingMessage(finding.code, finding.message)}
              </p>
              {finding.measuredValue === null || finding.threshold === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  Đã đo {String(finding.measuredValue)}; ngưỡng {finding.threshold}.
                </p>
              )}
              {finding.recommendation === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  {getFindingRecommendation(finding.code, finding.recommendation)}
                </p>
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
      <div aria-label="Đang tải phân tích thời tiết" className="space-y-3" role="status">
        <div className="h-20 animate-pulse border bg-muted" />
        <div className="h-40 animate-pulse border bg-muted" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p>Chi tiết thời tiết hiện không khả dụng. Hãy thử lại trước khi dùng kết quả này.</p>
        <button
          className="inline-flex h-10 items-center gap-2 border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Thử tải lại chi tiết thời tiết
        </button>
      </div>
    );
  }
  if (analysis === undefined) {
    return previousAnalysis === undefined ? null : (
      <p className="text-sm text-muted-foreground">
        Kết quả thời tiết trước đó vẫn hiển thị bên dưới.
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
      ? 'Không có dữ liệu'
      : `${Math.round(analysis.provider.coverage.usableSampleRatio * 100)}%`;

  return (
    <section aria-label="Phân tích thời tiết" className="space-y-4">
      <div aria-live="polite" className="sr-only" role="status">
        {isRefreshing ? 'Đã bắt đầu làm mới thời tiết.' : ''}
      </div>
      {isPreviousResult && previousAnalysis !== undefined ? (
        <p className="border border-warning p-3 text-sm" role="status">
          Kết quả thời tiết trước đó được hiển thị khi phân tích mới chạy. Kết quả từ các lần phân
          tích riêng biệt không được trộn.
        </p>
      ) : null}
      <section className="space-y-3 border p-3" aria-labelledby="weather-summary-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-semibold" id="weather-summary-heading">
              Tóm tắt thời tiết
            </h4>
            <p className="mt-1 text-sm text-muted-foreground">{providerMessage(analysis)}</p>
          </div>
          <button
            className="motion-action inline-flex h-10 items-center gap-2 border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={!canRefresh || isRefreshing}
            onClick={onRefresh}
            type="button"
          >
            {isRefreshing ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <RefreshCw aria-hidden="true" className="size-4" />
            )}
            Lấy dữ liệu thời tiết mới
          </button>
        </div>
        {analysis.outdated || isRouteDirty ? (
          <p className="text-sm text-warning" role="status">
            {isRouteDirty
              ? 'Kết quả thời tiết phản ánh lộ trình đã lưu, không gồm thay đổi cục bộ chưa lưu.'
              : `Đã lỗi thời: kết quả này sử dụng phiên bản lộ trình ${analysis.routeVersion}.`}
          </p>
        ) : null}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Trạng thái nhà cung cấp</dt>
            <dd>{getStatusLabel(analysis.provider.status ?? analysis.provider.state)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Mức tin cậy</dt>
            <dd>
              {analysis.provider.confidenceLevel === null
                ? 'Không khả dụng'
                : `${getStatusLabel(analysis.provider.confidenceLevel)} ${analysis.provider.confidence ?? 'Không có dữ liệu'}`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Mức bao phủ lộ trình</dt>
            <dd>
              {percent} ({analysis.provider.coverage.usableSampleCount}/
              {analysis.provider.coverage.sampleCount} mẫu sử dụng được)
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Độ mới dữ liệu</dt>
            <dd>
              {analysis.provider.freshness === null || analysis.provider.freshness === undefined
                ? 'Không có dữ liệu'
                : getStatusLabel(analysis.provider.freshness)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Giới hạn gió đã dùng</dt>
            <dd>{formatNumber(analysis.provider.effectiveWindLimitMps, 'm/s')}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Phát hiện</dt>
            <dd>
              {blockers.length} vấn đề chặn, {warnings.length} cảnh báo
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Nguồn</dt>
            <dd>{analysis.provider.name ?? 'Không có dữ liệu'}</dd>
          </div>
        </dl>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Chi tiết mức tin cậy</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {analysis.provider.confidenceReasons.map((reason) => (
              <li key={reason}>{confidenceReason(reason)}</li>
            ))}
          </ul>
          <p className="mt-2 text-muted-foreground">
            Mức tin cậy là chỉ báo chất lượng dữ liệu, không phải xác suất an toàn chuyến bay hoặc
            phê duyệt vận hành.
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
            Vấn đề chặn về thời tiết
          </h4>
          {blockers.map((finding) => (
            <p key={`${finding.code}-${finding.sampleKey ?? 'summary'}`} className="text-sm">
              {getFindingMessage(finding.code, finding.message)}{' '}
              {getFindingRecommendation(finding.code, finding.recommendation) ?? ''}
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
            Cảnh báo thời tiết
          </h4>
          {warnings
            .filter((finding) => finding.sampleKey === null)
            .map((finding) => (
              <p key={`${finding.code}-summary`} className="text-sm">
                {getFindingMessage(finding.code, finding.message)}{' '}
                {getFindingRecommendation(finding.code, finding.recommendation) ?? ''}
              </p>
            ))}
        </section>
      )}
      {home === undefined ? null : (
        <section className="space-y-2" aria-labelledby="weather-home-heading">
          <h4 className="font-semibold" id="weather-home-heading">
            Thời tiết tại điểm xuất phát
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
          Mẫu thời tiết trên lộ trình
        </h4>
        {routeSamples.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Không tạo được mẫu đại diện trên lộ trình từ dữ liệu dự báo hiện có.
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
        aria-label="Nguồn và giới hạn dữ liệu thời tiết"
      >
        <p className="flex items-center gap-2 font-medium text-foreground">
          <CloudRain aria-hidden="true" className="size-4" />
          Nguồn thời tiết
        </p>
        <p className="mt-2">
          {analysis.provider.name ?? 'Nhà cung cấp thời tiết'} cung cấp dữ liệu dự báo hỗ trợ lập kế
          hoạch và có thể thay đổi. Dữ liệu này không thay thế nguồn hàng không hoặc khí tượng chính
          thức.
        </p>
        {analysis.provider.attribution.required &&
        analysis.provider.attribution.licenseUrl !== null ? (
          <a
            className="mt-2 inline-block underline underline-offset-2"
            href={analysis.provider.attribution.licenseUrl}
            rel="noreferrer"
            target="_blank"
          >
            Ghi nhận và giấy phép nhà cung cấp
          </a>
        ) : null}
        <p className="mt-2 flex items-center gap-2">
          <Thermometer aria-hidden="true" className="size-4" />
          Nhiệt độ chỉ được hiển thị dưới dạng dự báo; MVP này không đánh giá giới hạn nhiệt độ vận
          hành của drone.
        </p>
        <p className="mt-2 flex items-center gap-2">
          <Wind aria-hidden="true" className="size-4" />
          Hướng gió cho biết gió thổi từ đâu theo dữ liệu Open-Meteo.
        </p>
      </section>
    </section>
  );
}
