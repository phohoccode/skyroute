import type {
  FlightPlanTemplateCategory,
  FlightPlanTemplateDiscoveryFilter,
  FlightPlanTemplateDiscoverySort,
} from './types';

type SearchParameters = Readonly<{ get(name: string): string | null }>;

const categories = new Set<FlightPlanTemplateCategory>([
  'COASTAL',
  'MOUNTAIN',
  'OTHER',
  'SCENIC',
  'URBAN',
]);

function positiveNumber(parameters: SearchParameters, key: string): number | undefined {
  const raw = parameters.get(key);
  if (raw === null || raw.trim().length === 0) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function positiveInteger(parameters: SearchParameters, key: string, fallback: number): number {
  const value = Number(parameters.get(key));
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function readDiscoveryFilter(
  parameters: SearchParameters,
  pageSize: number,
): FlightPlanTemplateDiscoveryFilter {
  const rawCategory = parameters.get('category');
  const rawSort = parameters.get('sort');
  const q = parameters.get('q')?.trim().replace(/\s+/g, ' ');
  return {
    page: positiveInteger(parameters, 'page', 1),
    pageSize,
    sort: rawSort === 'MOST_USED' || rawSort === 'MOST_SAVED' ? rawSort : 'NEWEST',
    ...(q === undefined || q.length === 0 ? {} : { q }),
    ...(rawCategory !== null && categories.has(rawCategory as FlightPlanTemplateCategory)
      ? { category: rawCategory as FlightPlanTemplateCategory }
      : {}),
    ...(positiveNumber(parameters, 'minDistanceMeters') === undefined
      ? {}
      : { minDistanceMeters: positiveNumber(parameters, 'minDistanceMeters') }),
    ...(positiveNumber(parameters, 'maxDistanceMeters') === undefined
      ? {}
      : { maxDistanceMeters: positiveNumber(parameters, 'maxDistanceMeters') }),
    ...(positiveNumber(parameters, 'minDurationSeconds') === undefined
      ? {}
      : { minDurationSeconds: positiveNumber(parameters, 'minDurationSeconds') }),
    ...(positiveNumber(parameters, 'maxDurationSeconds') === undefined
      ? {}
      : { maxDurationSeconds: positiveNumber(parameters, 'maxDurationSeconds') }),
  };
}

export const templateCategoryLabels: Readonly<Record<FlightPlanTemplateCategory, string>> = {
  COASTAL: 'Ven biển',
  MOUNTAIN: 'Đồi núi',
  OTHER: 'Khác',
  SCENIC: 'Cảnh quan',
  URBAN: 'Đô thị',
};

export const templateSortLabels: Readonly<Record<FlightPlanTemplateDiscoverySort, string>> = {
  MOST_SAVED: 'Được lưu nhiều nhất',
  MOST_USED: 'Được dùng nhiều nhất',
  NEWEST: 'Mới công bố',
};

export function formatTemplateDistance(distanceMeters: string): string {
  const distance = Number(distanceMeters);
  return distance >= 1_000
    ? `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(distance / 1_000)} km`
    : `${Math.round(distance)} m`;
}

export function formatTemplateDuration(durationSeconds: string): string {
  const totalMinutes = Math.max(1, Math.round(Number(durationSeconds) / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours === 0 ? `${minutes} phút` : `${hours} giờ ${minutes} phút`;
}
