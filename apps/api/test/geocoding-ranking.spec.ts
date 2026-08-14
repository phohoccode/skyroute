import { describe, expect, it } from 'vitest';

import type { GeocodingProviderCandidate } from '@api/modules/geocoding/geocoding.contract';
import {
  mergeGeocodingCandidates,
  getGeocodingFallbackQuery,
  getGeocodingFallbackTypes,
  normalizeGeocodingText,
  rankGeocodingCandidates,
  scoreGeocodingCandidate,
  shouldUseGeocodingProximity,
} from '@api/modules/geocoding/geocoding-ranking';

function candidate(
  overrides: Partial<GeocodingProviderCandidate> = {},
): GeocodingProviderCandidate {
  return {
    country: 'Việt Nam',
    district: null,
    displayName: 'Địa điểm, Việt Nam',
    id: 'maptiler:fixture',
    latitude: 16,
    locality: null,
    longitude: 106,
    name: 'Địa điểm',
    providerPosition: 0,
    providerRelevance: 0.7,
    region: null,
    type: 'poi',
    ...overrides,
  };
}

describe('Vietnam-first geocoding ranking', () => {
  it.each([
    ['Hồ Hoàn Kiếm', 'ho hoan kiem'],
    ['Ho Hoan Kiem', 'ho hoan kiem'],
    ['Bà Rịa - Vũng Tàu', 'ba ria vung tau'],
    ['  ĐẠI   CỒ VIỆT, ', 'dai co viet'],
    ['TP.HCM', 'thanh pho ho chi minh'],
    ['TPHCM', 'thanh pho ho chi minh'],
  ])('normalizes %s for comparison without changing display data', (value, expected) => {
    expect(normalizeGeocodingText(value)).toBe(expected);
  });

  it('ranks the correct Hanoi POI above misleading Ho Chi Minh candidates', () => {
    const query = 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội';
    const providerOrder = [
      candidate({
        district: 'Quận 1',
        displayName: 'Đường Hồ Chí Minh, Quận 1, Thành phố Hồ Chí Minh',
        id: 'maptiler:wrong-hcm',
        latitude: 10.77,
        locality: 'Thành phố Hồ Chí Minh',
        longitude: 106.7,
        name: 'Đường Hồ Chí Minh',
        providerPosition: 0,
        providerRelevance: 0.98,
        region: 'Thành phố Hồ Chí Minh',
        type: 'road',
      }),
      candidate({
        district: 'Ba Đình',
        displayName: 'Ba Đình, Thanh Hóa, Việt Nam',
        id: 'maptiler:wrong-ba-dinh',
        name: 'Ba Đình',
        providerPosition: 1,
        providerRelevance: 0.9,
        region: 'Thanh Hóa',
        type: 'locality',
      }),
      candidate({
        district: 'Ba Đình',
        displayName: 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội, Việt Nam',
        id: 'maptiler:correct',
        latitude: 21.0367,
        locality: 'Hà Nội',
        longitude: 105.8346,
        name: 'Lăng Chủ tịch Hồ Chí Minh',
        providerPosition: 2,
        providerRelevance: 0.86,
        region: 'Hà Nội',
      }),
      candidate({
        displayName: 'Hà Nội, Việt Nam',
        id: 'maptiler:hanoi',
        locality: 'Hà Nội',
        name: 'Hà Nội',
        providerPosition: 3,
        region: 'Hà Nội',
        type: 'region',
      }),
    ];

    const ranked = rankGeocodingCandidates(query, providerOrder, null);

    expect(ranked[0]?.candidate.id).toBe('maptiler:correct');
    expect(ranked[0]?.score.context).toBeGreaterThan(ranked[1]?.score.context ?? 0);
    expect(ranked.map(({ candidate: item }) => item.id)).toEqual(
      rankGeocodingCandidates(query, providerOrder, null).map(({ candidate: item }) => item.id),
    );
  });

  it('prioritizes a leading place name over administrative names later in an unstructured query', () => {
    const query = 'Long Hải Bà Rịa Vũng Tàu';
    const ranked = rankGeocodingCandidates(
      query,
      [
        candidate({
          displayName: 'Bà Rịa - Vũng Tàu, Phường Phú Mỹ, Việt Nam',
          id: 'maptiler:regional-name',
          locality: 'Bà Rịa - Vũng Tàu',
          name: 'Bà Rịa - Vũng Tàu',
          providerPosition: 1,
          providerRelevance: 0.48,
          type: 'place',
        }),
        candidate({
          displayName: 'Long Hải, Việt Nam',
          district: null,
          id: 'maptiler:long-hai',
          locality: 'Long Hải',
          name: 'Long Hải',
          providerPosition: 7,
          providerRelevance: 0.287,
          region: 'Thành phố Hồ Chí Minh',
          type: 'municipality',
        }),
      ],
      null,
    );

    expect(ranked[0]?.candidate.id).toBe('maptiler:long-hai');
    expect(ranked[0]?.score.leadingName).toBe(0.18);
    expect(ranked[1]?.score.context).toBe(0);
  });

  it('keeps no-accent matching equivalent and preserves provider relevance as a bounded signal', () => {
    const intended = candidate({
      district: 'Ba Đình',
      displayName: 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội',
      locality: 'Hà Nội',
      name: 'Lăng Chủ tịch Hồ Chí Minh',
      region: 'Hà Nội',
    });
    const accented = scoreGeocodingCandidate(
      'Lăng Chủ tịch Hồ Chí Minh Ba Đình Hà Nội',
      intended,
      null,
    );
    const unaccented = scoreGeocodingCandidate(
      'lang chu tich ho chi minh ba dinh ha noi',
      intended,
      null,
    );
    expect(unaccented.total).toBeCloseTo(accented.total, 8);
    expect(accented.provider).toBeGreaterThan(0);
    expect(accented.provider).toBeLessThanOrEqual(0.12);
  });

  it('uses proximity for generic searches but not explicit place names', () => {
    expect(shouldUseGeocodingProximity('công viên')).toBe(true);
    expect(shouldUseGeocodingProximity('cafe')).toBe(true);
    expect(shouldUseGeocodingProximity('Công viên Tao Đàn')).toBe(false);
    expect(shouldUseGeocodingProximity('Ba Đình Hà Nội')).toBe(false);
  });

  it('keeps viewport proximity decisive for generic category searches', () => {
    const near = candidate({
      district: 'Quận 1',
      displayName: 'Công viên gần, Quận 1, Thành phố Hồ Chí Minh',
      id: 'maptiler:near',
      latitude: 10.78,
      locality: 'Thành phố Hồ Chí Minh',
      longitude: 106.7,
      name: 'Công viên gần',
      region: 'Thành phố Hồ Chí Minh',
    });
    const far = candidate({
      district: 'Ba Đình',
      displayName: 'Công viên xa, Hà Nội',
      id: 'maptiler:far',
      latitude: 21.03,
      longitude: 105.83,
      name: 'Công viên xa',
    });

    const ranked = rankGeocodingCandidates('công viên', [near, far], {
      latitude: 10.77,
      longitude: 106.7,
    });
    expect(ranked[0]?.candidate.id).toBe('maptiler:near');
  });

  it('uses the leading place/address segment for one structured fuzzy fallback', () => {
    expect(getGeocodingFallbackQuery('Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội')).toBe(
      'Lăng Chủ tịch Hồ Chí Minh',
    );
    expect(getGeocodingFallbackQuery('lang chu tich ho chi mih')).toBe('lang chu tich ho chi mih');
    expect(getGeocodingFallbackTypes('Lăng Chủ tịch Hồ Chí Minh')).toEqual(['poi']);
    expect(getGeocodingFallbackTypes('1 Đại Cồ Việt, Hà Nội')).toEqual(['address']);
    expect(getGeocodingFallbackTypes('Ba Đình Hà Nội')).toBeUndefined();
  });

  it('deduplicates stable IDs and near-identical presentations without merging distinct places', () => {
    const first = candidate({ id: 'maptiler:same', providerRelevance: 0.7 });
    const stronger = candidate({ id: 'maptiler:same', providerRelevance: 0.9 });
    const alternateId = candidate({
      id: 'maptiler:alternate',
      latitude: first.latitude + 0.000_01,
      longitude: first.longitude - 0.000_01,
    });
    const distinct = candidate({ id: 'maptiler:distinct', name: 'Địa điểm khác' });

    const merged = mergeGeocodingCandidates([first], [stronger, alternateId, distinct]);

    expect(merged).toHaveLength(2);
    expect(merged[0]?.providerRelevance).toBe(0.9);
    expect(merged[1]?.id).toBe('maptiler:distinct');
  });
});
