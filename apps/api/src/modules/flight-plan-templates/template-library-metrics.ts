import type { EntityManager, SelectQueryBuilder } from 'typeorm';

import { FlightLogQualityStatus } from '@api/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import { SavedFlightPlanTemplate } from './entities/saved-flight-plan-template.entity';
import type { FlightPlanTemplate } from './entities/flight-plan-template.entity';

export type FlightPlanTemplateMetrics = Readonly<{
  confirmedFlightCount: number;
  saveCount: number;
  savedByCurrentUser: boolean;
  useCount: number;
  usedByCurrentUser: boolean;
}>;

export function addTemplateLibraryMetrics(
  query: SelectQueryBuilder<FlightPlanTemplate>,
  userId: string,
): void {
  query
    .addSelect(
      (usage) =>
        usage
          .select('COUNT(*)')
          .from(FlightPlan, 'usagePlan')
          .where('usagePlan.source_template_id = template.id'),
      'useCount',
    )
    .addSelect(
      (confirmed) =>
        confirmed
          .select('COUNT(DISTINCT confirmedPlan.id)')
          .from(FlightPlan, 'confirmedPlan')
          .innerJoin(
            FlightLog,
            'confirmedLog',
            `confirmedLog.flight_plan_id = confirmedPlan.id
             AND confirmedLog.quality_status = :confirmedFlightLogStatus
             AND confirmedLog.archived_at IS NULL`,
          )
          .where('confirmedPlan.source_template_id = template.id')
          .andWhere('confirmedPlan.source_template_version_id IS NOT NULL'),
      'confirmedFlightCount',
    )
    .addSelect(
      (saves) =>
        saves
          .select('COUNT(*)')
          .from(SavedFlightPlanTemplate, 'savedCount')
          .where('savedCount.template_id = template.id'),
      'saveCount',
    )
    .addSelect(
      (saved) =>
        saved
          .select('COUNT(*)')
          .from(SavedFlightPlanTemplate, 'currentUserSave')
          .where('currentUserSave.template_id = template.id')
          .andWhere('currentUserSave.user_id = :metricsUserId'),
      'savedByCurrentUser',
    )
    .addSelect(
      (used) =>
        used
          .select('COUNT(*)')
          .from(FlightPlan, 'currentUserUsage')
          .where('currentUserUsage.source_template_id = template.id')
          .andWhere('currentUserUsage.owner_id = :metricsUserId'),
      'usedByCurrentUser',
    )
    .setParameter('confirmedFlightLogStatus', FlightLogQualityStatus.CONFIRMED)
    .setParameter('metricsUserId', userId);
}

function numeric(raw: Readonly<Record<string, unknown>>, key: string): number {
  const value = Number(raw[key] ?? 0);
  return Number.isFinite(value) ? value : 0;
}

export function templateMetricsFromRaw(
  raw: Readonly<Record<string, unknown>> | undefined,
): FlightPlanTemplateMetrics {
  const row = raw ?? {};
  return {
    confirmedFlightCount: numeric(row, 'confirmedFlightCount'),
    saveCount: numeric(row, 'saveCount'),
    savedByCurrentUser: numeric(row, 'savedByCurrentUser') > 0,
    useCount: numeric(row, 'useCount'),
    usedByCurrentUser: numeric(row, 'usedByCurrentUser') > 0,
  };
}

export async function loadTemplateMetrics(
  manager: EntityManager,
  templateId: string,
  userId: string,
): Promise<FlightPlanTemplateMetrics> {
  const [useCount, confirmedFlightCount, saveCount, savedByCurrentUser, usedByCurrentUser] =
    await Promise.all([
      manager.getRepository(FlightPlan).countBy({ sourceTemplateId: templateId }),
      loadConfirmedFlightCount(manager, { templateId }),
      manager.getRepository(SavedFlightPlanTemplate).countBy({ templateId }),
      manager.getRepository(SavedFlightPlanTemplate).countBy({ templateId, userId }),
      manager.getRepository(FlightPlan).countBy({ ownerId: userId, sourceTemplateId: templateId }),
    ]);
  return {
    confirmedFlightCount,
    saveCount,
    savedByCurrentUser: savedByCurrentUser > 0,
    useCount,
    usedByCurrentUser: usedByCurrentUser > 0,
  };
}

export async function loadConfirmedFlightCount(
  manager: EntityManager,
  filter: Readonly<{ templateId: string; versionId?: string }>,
): Promise<number> {
  const query = manager
    .getRepository(FlightPlan)
    .createQueryBuilder('confirmedPlan')
    .innerJoin(
      FlightLog,
      'confirmedLog',
      `confirmedLog.flight_plan_id = confirmedPlan.id
       AND confirmedLog.quality_status = :confirmedFlightLogStatus
       AND confirmedLog.archived_at IS NULL`,
      { confirmedFlightLogStatus: FlightLogQualityStatus.CONFIRMED },
    )
    .select('COUNT(DISTINCT confirmedPlan.id)', 'count')
    .where('confirmedPlan.source_template_id = :templateId', {
      templateId: filter.templateId,
    })
    .andWhere('confirmedPlan.source_template_version_id IS NOT NULL');
  if (filter.versionId !== undefined) {
    query.andWhere('confirmedPlan.source_template_version_id = :versionId', {
      versionId: filter.versionId,
    });
  }
  const row = await query.getRawOne<Readonly<{ count: string | number }>>();
  return Number(row?.count ?? 0);
}

export async function loadConfirmedFlightCountsByVersion(
  manager: EntityManager,
  templateId: string,
  versionIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (versionIds.length === 0) return new Map();
  const rows = await manager
    .getRepository(FlightPlan)
    .createQueryBuilder('confirmedPlan')
    .innerJoin(
      FlightLog,
      'confirmedLog',
      `confirmedLog.flight_plan_id = confirmedPlan.id
       AND confirmedLog.quality_status = :confirmedFlightLogStatus
       AND confirmedLog.archived_at IS NULL`,
      { confirmedFlightLogStatus: FlightLogQualityStatus.CONFIRMED },
    )
    .select('confirmedPlan.source_template_version_id', 'versionId')
    .addSelect('COUNT(DISTINCT confirmedPlan.id)', 'confirmedFlightCount')
    .where('confirmedPlan.source_template_id = :templateId', { templateId })
    .andWhere('confirmedPlan.source_template_version_id IN (:...versionIds)', { versionIds })
    .groupBy('confirmedPlan.source_template_version_id')
    .getRawMany<Readonly<{ confirmedFlightCount: string | number; versionId: string | number }>>();
  return new Map(rows.map((row) => [String(row.versionId), Number(row.confirmedFlightCount)]));
}
