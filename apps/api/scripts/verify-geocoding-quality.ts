import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';

import { config as loadEnvironment } from 'dotenv';
import type { ConfigType } from '@nestjs/config';

import type { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import type { geocodingConfig } from '@api/config/geocoding.config';
import { parseApplicationEnvironment } from '@api/config/environment';
import { GeocodingService } from '@api/modules/geocoding/geocoding.service';
import { normalizeGeocodingText } from '@api/modules/geocoding/geocoding-ranking';
import {
  MapTilerGeocodingProvider,
  type GeocodingFetch,
} from '@api/modules/geocoding/maptiler-geocoding.provider';

loadEnvironment({ path: resolve(process.cwd(), '.env'), quiet: true });

const environment = parseApplicationEnvironment(process.env);
assert(environment.GEOCODING_API_KEY.length > 0, 'GEOCODING_API_KEY is not configured');

const providerConfig = {
  apiBaseUrl: environment.GEOCODING_API_BASE_URL,
  apiKey: environment.GEOCODING_API_KEY,
  countryBias: environment.GEOCODING_COUNTRY_BIAS,
  provider: environment.GEOCODING_PROVIDER,
  requestTimeoutMs: environment.GEOCODING_REQUEST_TIMEOUT_MS,
} as ConfigType<typeof geocodingConfig>;

let providerCalls = 0;
const trackedFetch: GeocodingFetch = (input, init) => {
  providerCalls += 1;
  return fetch(input, init);
};
const provider = new MapTilerGeocodingProvider(providerConfig, trackedFetch);
const logger = {
  log: () => undefined,
  warn: () => undefined,
} as unknown as StructuredLoggerService;
const service = new GeocodingService(provider, providerConfig, logger);
const queries = [
  'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội',
  'Ba Đình Hà Nội',
  'Chợ Bến Thành',
  'cho ben thanh',
  'Hồ Hoàn Kiếm',
  'Long Hải Bà Rịa Vũng Tàu',
] as const;

async function main(): Promise<void> {
  const strict = await provider.search({
    autocomplete: true,
    country: 'vn',
    fuzzyMatch: false,
    limit: 10,
    query: queries[0],
  });
  console.log(
    JSON.stringify({
      providerOrder: strict.candidates.slice(0, 4).map((candidate) => candidate.displayName),
      query: queries[0],
    }),
  );

  for (const query of [queries[0], 'Chợ Bến Thành']) {
    const poi = await provider.search({
      autocomplete: false,
      country: 'vn',
      fuzzyMatch: true,
      limit: 10,
      query,
      types: ['poi'],
    });
    console.log(
      JSON.stringify({
        poiProviderOrder: poi.candidates.slice(0, 4).map((candidate) => candidate.displayName),
        query,
      }),
    );
  }

  let motivatingResult: Awaited<ReturnType<GeocodingService['search']>> | undefined;
  for (const query of queries) {
    const callsBefore = providerCalls;
    const startedAt = performance.now();
    const result = await service.search({
      lat: 10.7769,
      limit: 6,
      lng: 106.7009,
      q: query,
    });
    if (query === queries[0]) motivatingResult = result;
    console.log(
      JSON.stringify({
        durationMs: Math.round(performance.now() - startedAt),
        providerCalls: providerCalls - callsBefore,
        query,
        topResults: result.items.slice(0, 3).map((item) => item.displayName),
      }),
    );
  }

  assert(motivatingResult !== undefined);
  const top = motivatingResult.items[0];
  assert(top !== undefined, 'Motivating query returned no results');
  const normalizedTop = normalizeGeocodingText(
    [top.name, top.district, top.locality, top.region].filter(Boolean).join(' '),
  );
  assert(
    normalizedTop.includes('lang chu tich ho chi minh') &&
      top.latitude >= 20 &&
      top.latitude <= 22 &&
      top.longitude >= 105 &&
      top.longitude <= 107,
    'Motivating query did not rank the Hanoi mausoleum result first',
  );
}

void main();
