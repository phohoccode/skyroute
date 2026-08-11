import type { SelectQueryBuilder } from 'typeorm';

import type { FlightPlanTemplate } from './entities/flight-plan-template.entity';

export function addTemplatePoiCount(
  query: SelectQueryBuilder<FlightPlanTemplate>,
): SelectQueryBuilder<FlightPlanTemplate> {
  return query.addSelect(
    (subQuery) =>
      subQuery
        .select('COUNT(*)')
        .from('flight_plan_template_version_waypoints', 'poiWaypoint')
        .where('poiWaypoint.version_id = version.id')
        .andWhere('poiWaypoint.poi_type IS NOT NULL'),
    'poiCount',
  );
}

export function templatePoiCountFromRaw(row?: Readonly<Record<string, unknown>>): number {
  const count = Number(row?.poiCount ?? 0);
  return Number.isFinite(count) ? count : 0;
}
