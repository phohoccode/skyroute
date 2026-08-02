import type { WeatherAnalysis } from '../api/analysis-api';
import { formatUiDateTime, getUiTimeZone } from '@web/lib/date-time';

const compass = ['B', 'ĐB', 'Đ', 'ĐN', 'N', 'TN', 'T', 'TB'] as const;

export function compassDirection(degrees: number | null): string | null {
  if (degrees === null || !Number.isFinite(degrees)) return null;
  const normalized = ((degrees % 360) + 360) % 360;
  return compass[Math.floor((normalized + 22.5) / 45) % compass.length] ?? null;
}

export function windDirectionText(degrees: number | null): string {
  const compassLabel = compassDirection(degrees);
  return degrees === null || compassLabel === null
    ? 'Không có hướng'
    : `${degrees.toFixed(0)} độ ${compassLabel}, gió thổi từ hướng này`;
}

export function formatNumber(value: number | null, unit: string, digits = 1): string {
  return value === null ? 'Không có dữ liệu' : `${value.toFixed(digits)} ${unit}`;
}

export function formatVisibility(value: number | null): string {
  if (value === null) return 'Không có dữ liệu';
  return value >= 1_000 ? `${(value / 1_000).toFixed(1)} km` : `${value.toFixed(0)} m`;
}

export function formatTimestamp(value: string | null): string {
  const formatted = formatUiDateTime(value);
  return formatted === 'Không có dữ liệu' ? formatted : `${formatted} (${getUiTimeZone()})`;
}

export function sampleLabel(sample: WeatherAnalysis['samples'][number]): string {
  if (sample.sampleType === 'HOME') return 'Điểm xuất phát';
  if (sample.sampleType === 'WAYPOINT') return `Điểm hành trình ${sample.waypointOrder ?? '?'}`;
  if (sample.segmentIndex === null) return 'Mẫu lộ trình';
  return `Chặng lộ trình ${sample.segmentIndex + 1}`;
}

const weatherConditionLabels: Readonly<Record<string, string>> = {
  CLEAR: 'Trời quang',
  CLOUDY: 'Nhiều mây',
  FOG: 'Có sương mù',
  RAIN: 'Có mưa',
  SNOW: 'Có tuyết',
  THUNDERSTORM: 'Có dông',
};

export function weatherConditionLabel(condition: string | null): string {
  if (condition === null) return 'Không có dữ liệu';
  return weatherConditionLabels[condition] ?? 'Điều kiện thời tiết chưa xác định';
}

export function confidenceReason(reason: string): string {
  const messages: Readonly<Record<string, string>> = {
    EXTENDED_FORECAST_LEAD: 'Dự báo cách thời điểm bay vài ngày.',
    FORECAST_LEAD_OVER_24H: 'Dự báo cách thời điểm bay hơn 24 giờ.',
    FORECAST_TIME_OFFSET: 'Thời điểm bản ghi dự báo khác thời điểm mục tiêu của nhiệm vụ.',
    FULL_COVERAGE_FRESH_FORECAST: 'Dữ liệu dự báo mới bao phủ toàn bộ lộ trình.',
    HOME_SAMPLE_UNAVAILABLE: 'Không có mẫu thời tiết bắt buộc tại điểm xuất phát.',
    LONG_FORECAST_LEAD: 'Dự báo còn quá xa thời điểm nhiệm vụ.',
    NO_USABLE_SAMPLES: 'Không có mẫu thời tiết sử dụng được.',
    PARTIAL_SAMPLE_COVERAGE: 'Một số mẫu lộ trình không khả dụng.',
    STALE_FALLBACK_USED: 'Đã dùng dữ liệu dự phòng cũ vì chưa thể lấy dữ liệu mới.',
    WEATHER_FIELDS_MISSING: 'Một số trường thời tiết không khả dụng.',
  };
  return messages[reason] ?? 'Chất lượng dữ liệu thời tiết có giới hạn do nhà cung cấp báo cáo.';
}
