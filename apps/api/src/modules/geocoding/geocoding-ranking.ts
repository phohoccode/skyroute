import type { GeocodingProviderCandidate, GeocodingSearchItem } from './geocoding.contract';

export const GEOCODING_PROVIDER_CANDIDATE_LIMIT = 10;
export const GEOCODING_FALLBACK_MINIMUM_CANDIDATES = 3;
export const GEOCODING_FALLBACK_TOP_SCORE = 0.62;

const duplicateCoordinateTolerance = 0.000_05;
const administrativeTokens = new Set([
  'duong',
  'huyen',
  'phuong',
  'quan',
  'thanh',
  'pho',
  'thi',
  'tinh',
  'tran',
  'viet',
  'nam',
  'xa',
]);
const genericProximityQueries = new Set([
  'benh vien',
  'ca phe',
  'cafe',
  'cong vien',
  'ho',
  'khach san',
  'nha hang',
  'tram xang',
]);
const poiIntentPhrases = [
  'bao tang',
  'benh vien',
  'ben xe',
  'ca phe',
  'cafe',
  'cho',
  'chua',
  'cong vien',
  'dai hoc',
  'khach san',
  'lang',
  'nha hang',
  'nha tho',
  'san bay',
  'truong',
] as const;

export type GeocodingScoreBreakdown = Readonly<{
  context: number;
  leadingName: number;
  name: number;
  proximity: number;
  provider: number;
  queryCoverage: number;
  total: number;
  type: number;
}>;

export type RankedGeocodingCandidate = Readonly<{
  candidate: GeocodingProviderCandidate;
  score: GeocodingScoreBreakdown;
}>;

export function normalizeGeocodingText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\btp\s*\.?\s*hcm\b|\btphcm\b|\btp\s+ho\s+chi\s+minh\b/g, 'thanh pho ho chi minh')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokens(value: string): readonly string[] {
  return normalizeGeocodingText(value).split(' ').filter(Boolean);
}

function significantTokens(value: string): readonly string[] {
  return tokens(value).filter((token) => !administrativeTokens.has(token));
}

function coverage(needles: readonly string[], haystack: ReadonlySet<string>): number {
  if (needles.length === 0) return 0;
  return needles.filter((token) => haystack.has(token)).length / needles.length;
}

function includesPhrase(query: string, value: string | null): boolean {
  if (value === null) return false;
  const normalized = normalizeGeocodingText(value);
  return normalized.length > 1 && ` ${query} `.includes(` ${normalized} `);
}

function nameScore(query: string, candidateName: string): number {
  const name = normalizeGeocodingText(candidateName);
  if (query === name) return 1;
  if (query.startsWith(`${name} `)) {
    const tokenRatio =
      significantTokens(name).length / Math.max(1, significantTokens(query).length);
    return Math.min(0.95, 0.55 + tokenRatio * 0.4);
  }
  if (name.startsWith(`${query} `)) return 0.9;
  const queryTokenSet = new Set(significantTokens(query));
  const candidateTokens = significantTokens(name);
  const candidateCoverage = coverage(candidateTokens, queryTokenSet);
  const queryCoverage = coverage(significantTokens(query), new Set(candidateTokens));
  return Math.min(0.84, candidateCoverage * 0.64 + queryCoverage * 0.2);
}

function contextScore(query: string, candidate: GeocodingProviderCandidate): number {
  const candidateName = normalizeGeocodingText(candidate.name);
  const matchesDistinctContext = (value: string | null): boolean =>
    value !== null &&
    (normalizeGeocodingText(value) !== candidateName || query === candidateName) &&
    includesPhrase(query, value);
  const district = matchesDistinctContext(candidate.district) ? 0.35 : 0;
  const locality = matchesDistinctContext(candidate.locality) ? 0.25 : 0;
  const region = matchesDistinctContext(candidate.region) ? 0.4 : 0;
  return Math.min(1, district + locality + region);
}

function leadingNameScore(query: string, candidateName: string): number {
  const queryTokens = significantTokens(query);
  const candidateTokens = significantTokens(candidateName);
  if (candidateTokens.length === 0 || candidateTokens.length >= queryTokens.length) return 0;
  return candidateTokens.every((token, index) => queryTokens[index] === token) ? 0.18 : 0;
}

function typeScore(query: string, candidate: GeocodingProviderCandidate): number {
  if (
    [candidate.locality, candidate.district, candidate.region].some(
      (value) => value !== null && normalizeGeocodingText(value) === query,
    )
  ) {
    return 1;
  }
  if (normalizeGeocodingText(candidate.name) === query) return 0.9;
  return candidate.type === 'poi' || candidate.type === 'address' ? 0.55 : 0.4;
}

function haversineDistanceKilometers(
  first: Readonly<{ latitude: number; longitude: number }>,
  second: Readonly<{ latitude: number; longitude: number }>,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function shouldUseGeocodingProximity(query: string): boolean {
  return genericProximityQueries.has(normalizeGeocodingText(query));
}

export function getGeocodingFallbackQuery(query: string): string {
  const primarySegment = query.split(',')[0]?.trim() ?? '';
  return primarySegment.length >= 3 ? primarySegment : query;
}

export function getGeocodingFallbackTypes(query: string): readonly string[] | undefined {
  const normalized = normalizeGeocodingText(query);
  if (/^\d/.test(normalized)) return ['address'];
  return poiIntentPhrases.some((phrase) => ` ${normalized} `.includes(` ${phrase} `))
    ? ['poi']
    : undefined;
}

export function scoreGeocodingCandidate(
  query: string,
  candidate: GeocodingProviderCandidate,
  proximity: Readonly<{ latitude: number; longitude: number }> | null,
): GeocodingScoreBreakdown {
  const normalizedQuery = normalizeGeocodingText(query);
  const candidateText = [
    candidate.name,
    candidate.displayName,
    candidate.district,
    candidate.locality,
    candidate.region,
    candidate.country,
  ]
    .filter((value): value is string => value !== null)
    .join(' ');
  const queryCoverage = coverage(
    significantTokens(normalizedQuery),
    new Set(significantTokens(candidateText)),
  );
  const name = nameScore(normalizedQuery, candidate.name) * 0.38;
  const leadingName = leadingNameScore(normalizedQuery, candidate.name);
  const context = contextScore(normalizedQuery, candidate) * 0.24;
  const provider = Math.min(1, Math.max(0, candidate.providerRelevance)) * 0.12;
  const type = typeScore(normalizedQuery, candidate) * 0.04;
  const proximityScore =
    proximity === null
      ? 0
      : (1 / (1 + haversineDistanceKilometers(proximity, candidate) / 25)) * 0.08;
  const total =
    name + leadingName + queryCoverage * 0.22 + context + provider + type + proximityScore;
  return {
    context,
    leadingName,
    name,
    proximity: proximityScore,
    provider,
    queryCoverage: queryCoverage * 0.22,
    total,
    type,
  };
}

export function rankGeocodingCandidates(
  query: string,
  candidates: readonly GeocodingProviderCandidate[],
  proximity: Readonly<{ latitude: number; longitude: number }> | null,
): readonly RankedGeocodingCandidate[] {
  return candidates
    .map((candidate) => ({
      candidate,
      score: scoreGeocodingCandidate(query, candidate, proximity),
    }))
    .sort(
      (first, second) =>
        second.score.total - first.score.total ||
        second.candidate.providerRelevance - first.candidate.providerRelevance ||
        first.candidate.providerPosition - second.candidate.providerPosition ||
        first.candidate.id.localeCompare(second.candidate.id),
    );
}

function sameCoordinates(
  first: GeocodingProviderCandidate,
  second: GeocodingProviderCandidate,
): boolean {
  return (
    Math.abs(first.latitude - second.latitude) <= duplicateCoordinateTolerance &&
    Math.abs(first.longitude - second.longitude) <= duplicateCoordinateTolerance
  );
}

function samePresentation(
  first: GeocodingProviderCandidate,
  second: GeocodingProviderCandidate,
): boolean {
  return (
    normalizeGeocodingText(first.name) === normalizeGeocodingText(second.name) &&
    normalizeGeocodingText(first.displayName) === normalizeGeocodingText(second.displayName)
  );
}

export function mergeGeocodingCandidates(
  ...groups: readonly (readonly GeocodingProviderCandidate[])[]
): readonly GeocodingProviderCandidate[] {
  const merged: GeocodingProviderCandidate[] = [];
  for (const candidate of groups.flat()) {
    const existingIndex = merged.findIndex(
      (existing) =>
        existing.id === candidate.id ||
        (samePresentation(existing, candidate) && sameCoordinates(existing, candidate)),
    );
    if (existingIndex < 0) {
      merged.push(candidate);
      continue;
    }
    const existing = merged[existingIndex];
    if (
      existing !== undefined &&
      (candidate.providerRelevance > existing.providerRelevance ||
        (candidate.providerRelevance === existing.providerRelevance &&
          candidate.providerPosition < existing.providerPosition))
    ) {
      merged[existingIndex] = candidate;
    }
  }
  return merged;
}

export function needsGeocodingFallback(
  ranked: readonly RankedGeocodingCandidate[],
  requestedLimit: number,
): boolean {
  const top = ranked[0];
  if (top === undefined) return true;
  if (top.score.total < GEOCODING_FALLBACK_TOP_SCORE) return true;
  return (
    ranked.length < Math.min(GEOCODING_FALLBACK_MINIMUM_CANDIDATES, requestedLimit) &&
    top.score.total < 0.78
  );
}

export function toPublicGeocodingItem(candidate: GeocodingProviderCandidate): GeocodingSearchItem {
  return {
    country: candidate.country,
    district: candidate.district,
    displayName: candidate.displayName,
    id: candidate.id,
    latitude: candidate.latitude,
    locality: candidate.locality,
    longitude: candidate.longitude,
    name: candidate.name,
    region: candidate.region,
    type: candidate.type,
  };
}
