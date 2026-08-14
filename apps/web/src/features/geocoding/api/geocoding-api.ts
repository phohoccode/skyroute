import type { RequestWithSession } from '@web/features/auth/api/api-client';

export type GeocodingSearchItem = Readonly<{
  country: string | null;
  district: string | null;
  displayName: string;
  id: string;
  latitude: number;
  locality: string | null;
  longitude: number;
  name: string;
  region: string | null;
  type: string | null;
}>;

export type GeocodingSearchResponse = Readonly<{
  attributions: readonly Readonly<{ label: string; url: string }>[];
  items: readonly GeocodingSearchItem[];
}>;

export type GeocodingProximity = Readonly<{ latitude: number; longitude: number }>;

export const geocodingQueryKeys = {
  all: ['geocoding'] as const,
  search: (query: string, proximity: GeocodingProximity | null) =>
    [
      'geocoding',
      'search',
      query,
      proximity?.latitude.toFixed(4) ?? null,
      proximity?.longitude.toFixed(4) ?? null,
    ] as const,
};

export function searchPlaces(
  request: RequestWithSession,
  query: string,
  proximity: GeocodingProximity | null,
  signal?: AbortSignal,
): Promise<GeocodingSearchResponse> {
  const parameters = new URLSearchParams({ limit: '6', q: query });
  if (proximity !== null) {
    parameters.set('lat', String(proximity.latitude));
    parameters.set('lng', String(proximity.longitude));
  }
  return request<GeocodingSearchResponse>(`/geocoding/search?${parameters.toString()}`, {
    signal,
  });
}
