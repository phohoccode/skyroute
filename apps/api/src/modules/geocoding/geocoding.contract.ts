export type GeocodingSearchInput = Readonly<{
  country?: string;
  latitude?: number;
  limit: number;
  longitude?: number;
  query: string;
}>;

export type GeocodingReverseInput = Readonly<{
  latitude: number;
  longitude: number;
}>;

export type GeocodingSearchItem = Readonly<{
  country: string | null;
  displayName: string;
  id: string;
  latitude: number;
  locality: string | null;
  longitude: number;
  name: string;
  region: string | null;
  type: string | null;
}>;

export type GeocodingAttribution = Readonly<{
  label: string;
  url: string;
}>;

export type GeocodingSearchResponse = Readonly<{
  attributions: readonly GeocodingAttribution[];
  items: readonly GeocodingSearchItem[];
}>;

export interface GeocodingProvider {
  reverse(input: GeocodingReverseInput): Promise<GeocodingSearchResponse>;
  search(input: GeocodingSearchInput): Promise<GeocodingSearchResponse>;
}

export const GEOCODING_PROVIDER = Symbol('GEOCODING_PROVIDER');
