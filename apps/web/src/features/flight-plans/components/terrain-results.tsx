'use client';

import { ChartNoAxesCombined, MapPin, RefreshCw } from 'lucide-react';

import type { TerrainAnalysis } from '../api/analysis-api';
import { getFindingMessage, getFindingRecommendation } from '@web/content/vi/domain-messages';
import {
  getAnalysisProviderLabel,
  getVerticalDatumLabel,
} from '@web/features/flight-plans/analysis-presentations';
import { StatusBadge } from '@web/components/status/status-badge';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { getTerrainSamplePresentation } from '../status-presentations';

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
  return value === null ? 'Không có dữ liệu' : `${value.toFixed(fractionDigits)} m`;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function profileMessage(analysis: TerrainAnalysis): string {
  if (analysis.provider.state === 'NOT_RUN') return 'Phân tích này chưa thu thập dữ liệu địa hình.';
  if (analysis.provider.state === 'UNAVAILABLE' || analysis.provider.status === 'FAILED') {
    return 'Dữ liệu địa hình không khả dụng. Hệ thống không hiển thị mặt phẳng hoặc hồ sơ địa hình ước đoán.';
  }
  if (analysis.provider.status === 'PARTIAL') {
    return 'Dữ liệu địa hình chỉ bao phủ một phần. Vùng nét đứt thể hiện nơi thiếu dữ liệu độ cao.';
  }
  return 'Độ cao địa hình được hiển thị cho lộ trình đã lưu, gồm cả chặng quay về.';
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
        Hồ sơ địa hình
      </h4>
      <div className="overflow-x-auto border bg-background p-2">
        <svg
          aria-describedby="terrain-profile-description"
          aria-label="Độ cao địa hình và độ cao dự kiến theo quãng đường tích lũy"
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
              aria-label="Thiếu dữ liệu độ cao"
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
                Quay về điểm xuất phát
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
        Đường liền: độ cao địa hình. Đường xanh nét đứt: độ cao dự kiến. Dải viền nét đứt: thiếu dữ
        liệu độ cao, không phải địa hình nội suy.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Độ cao địa hình</span>
        <span>Độ cao dự kiến</span>
        <span>Thiếu dữ liệu độ cao</span>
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
      <div aria-label="Đang tải phân tích địa hình" className="space-y-3" role="status">
        <div className="h-28 animate-pulse border bg-muted" />
        <div className="h-20 animate-pulse border bg-muted" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 border border-destructive p-3" role="alert">
        <p>Chi tiết địa hình hiện không khả dụng. Hãy thử lại trước khi dùng kết quả này.</p>
        <button
          className="inline-flex min-h-11 items-center gap-2 border px-3 text-sm font-medium"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Thử tải lại chi tiết địa hình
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
            Địa hình
          </h3>
          <p className="text-sm text-muted-foreground">{profileMessage(analysis)}</p>
        </div>
      </div>
      {analysis.outdated ? (
        <p className="text-sm text-warning">
          Kết quả này thuộc lộ trình cũ. Hãy lưu thay đổi và phân tích lại.
        </p>
      ) : null}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Mức bao phủ</dt>
          <dd>{percent(analysis.provider.coverage.ratio)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Khoảng hở ước tính tối thiểu</dt>
          <dd>{meters(analysis.summary.minimumClearanceMeters, 1)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Quãng đường thiếu dữ liệu</dt>
          <dd>{meters(analysis.provider.coverage.missingDistanceMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Độ phân giải</dt>
          <dd>{meters(analysis.provider.horizontalResolutionMeters)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Số mẫu khả dụng</dt>
          <dd>
            {analysis.provider.coverage.successfulSampleCount} trên{' '}
            {analysis.provider.coverage.requestedSampleCount}
          </dd>
        </div>
      </dl>
      {lowResolution ? (
        <p className="text-sm text-warning" role="status">
          Dữ liệu địa hình có độ phân giải thấp: chi tiết hồ sơ bị giới hạn theo độ phân giải nhà
          cung cấp.
        </p>
      ) : null}
      <TerrainProfile analysis={analysis} />
      {analysis.findings.length === 0 ? null : (
        <section aria-labelledby="terrain-findings-heading" className="space-y-2">
          <h4 className="font-semibold" id="terrain-findings-heading">
            Cảnh báo địa hình
          </h4>
          {analysis.findings.map((finding) => (
            <article
              className="border p-3 text-sm"
              key={`${finding.code}-${finding.sampleKey ?? 'summary'}`}
            >
              <StatusBadge presentation={getSeverityPresentation(finding.severity)} />
              <p className="mt-1 font-medium">{getFindingMessage(finding.code, finding.message)}</p>
              {finding.measuredValue === null || finding.threshold === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  Đã đo {meters(finding.measuredValue, 1)}; ngưỡng {meters(finding.threshold, 1)}.
                </p>
              )}
              {finding.recommendation === null ? null : (
                <p className="mt-1 text-muted-foreground">
                  {getFindingRecommendation(finding.code, finding.recommendation)}
                </p>
              )}
              {finding.sampleKey === null ? null : (
                <button
                  className="mt-2 inline-flex min-h-11 items-center gap-2 border px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onSelectSample(finding.sampleKey as string)}
                  type="button"
                >
                  <MapPin aria-hidden="true" className="size-4" />
                  Tập trung mẫu trên bản đồ
                </button>
              )}
            </article>
          ))}
        </section>
      )}
      <section aria-labelledby="terrain-samples-heading" className="space-y-2">
        <h4 className="font-semibold" id="terrain-samples-heading">
          Chi tiết mẫu địa hình
        </h4>
        <div className="max-h-64 overflow-auto border">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="p-2">Lộ trình</th>
                <th className="p-2">Địa hình</th>
                <th className="p-2">Khoảng hở</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Bản đồ</th>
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
                    {sample.segmentType === 'RETURN_HOME' ? '(quay về)' : ''}
                  </td>
                  <td className="p-2">{meters(sample.terrainElevationMeters, 1)}</td>
                  <td className="p-2">{meters(sample.clearanceMeters, 1)}</td>
                  <td className="p-2">
                    <StatusBadge presentation={getTerrainSamplePresentation(sample.status)} />
                  </td>
                  <td className="p-2">
                    <button
                      aria-label={`Tập trung mẫu bản đồ tại ${sample.cumulativeDistanceMeters.toFixed(0)} mét`}
                      aria-pressed={sample.sampleKey === selectedSampleKey}
                      className="motion-action inline-flex size-11 items-center justify-center rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => onSelectSample(sample.sampleKey)}
                      title="Tập trung mẫu trên bản đồ"
                      type="button"
                    >
                      <MapPin aria-hidden="true" className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section
        aria-label="Nguồn và giới hạn dữ liệu địa hình"
        className="border p-3 text-xs text-muted-foreground"
      >
        <p className="font-medium text-foreground">Nguồn và giới hạn dữ liệu địa hình</p>
        <p className="mt-2">
          Dữ liệu địa hình từ {getAnalysisProviderLabel(analysis.provider.name)} không bao gồm mọi
          chướng ngại vật, công trình, dây điện, cây hoặc vật thể di chuyển. Đây không phải dữ liệu
          khảo sát hoặc dữ liệu được chứng nhận hàng không.
        </p>
        <p className="mt-2">
          Khoảng hở được ước tính từ độ cao lộ trình, điểm xuất phát và dữ liệu địa hình của nguồn.
          Hãy kiểm tra địa hình cùng điều kiện vận hành tại chỗ trước chuyến bay.
        </p>
        <p className="mt-2">
          Mốc độ cao: {getVerticalDatumLabel(analysis.provider.verticalDatum)}; độ phân giải nguồn:{' '}
          {meters(analysis.provider.horizontalResolutionMeters)}.
        </p>
        <p className="mt-2">Bộ dữ liệu: {analysis.provider.sourceDataset ?? 'Không có dữ liệu'}.</p>
        {analysis.provider.attribution.sourceUrl === null ? null : (
          <a
            className="mt-2 inline-block underline underline-offset-2"
            href={analysis.provider.attribution.sourceUrl}
            rel="noreferrer"
            target="_blank"
          >
            Nguồn và ghi nhận nhà cung cấp
          </a>
        )}
      </section>
    </section>
  );
}
