export type GeocodingSearchInput = Readonly<{
  autocomplete: boolean;
  country?: string;
  fuzzyMatch: boolean;
  latitude?: number;
  limit: number;
  longitude?: number;
  query: string;
  types?: readonly string[];
}>;

export type GeocodingReverseInput = Readonly<{
  latitude: number;
  longitude: number;
}>;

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

export type GeocodingProviderCandidate = GeocodingSearchItem &
  Readonly<{
    providerPosition: number;
    providerRelevance: number;
  }>;

export type GeocodingAttribution = Readonly<{
  label: string;
  url: string;
}>;

export type GeocodingSearchResponse = Readonly<{
  attributions: readonly GeocodingAttribution[];
  items: readonly GeocodingSearchItem[];
}>;

export type GeocodingProviderSearchResponse = Readonly<{
  attributions: readonly GeocodingAttribution[];
  candidates: readonly GeocodingProviderCandidate[];
}>;

export interface GeocodingProvider {
  reverse(input: GeocodingReverseInput): Promise<GeocodingSearchResponse>;
  search(input: GeocodingSearchInput): Promise<GeocodingProviderSearchResponse>;
}

export const GEOCODING_PROVIDER = Symbol('GEOCODING_PROVIDER');
