import type { EntityManager, SelectQueryBuilder } from 'typeorm';

import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import { SavedFlightPlanTemplate } from './entities/saved-flight-plan-template.entity';
import type { FlightPlanTemplate } from './entities/flight-plan-template.entity';

export type FlightPlanTemplateMetrics = Readonly<{
  saveCount: number;
  savedByCurrentUser: boolean;
  usageCount: number;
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
      'usageCount',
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
    saveCount: numeric(row, 'saveCount'),
    savedByCurrentUser: numeric(row, 'savedByCurrentUser') > 0,
    usageCount: numeric(row, 'usageCount'),
    usedByCurrentUser: numeric(row, 'usedByCurrentUser') > 0,
  };
}

export async function loadTemplateMetrics(
  manager: EntityManager,
  templateId: string,
  userId: string,
): Promise<FlightPlanTemplateMetrics> {
  const [usageCount, saveCount, savedByCurrentUser, usedByCurrentUser] = await Promise.all([
    manager.getRepository(FlightPlan).countBy({ sourceTemplateId: templateId }),
    manager.getRepository(SavedFlightPlanTemplate).countBy({ templateId }),
    manager.getRepository(SavedFlightPlanTemplate).countBy({ templateId, userId }),
    manager.getRepository(FlightPlan).countBy({ ownerId: userId, sourceTemplateId: templateId }),
  ]);
  return {
    saveCount,
    savedByCurrentUser: savedByCurrentUser > 0,
    usageCount,
    usedByCurrentUser: usedByCurrentUser > 0,
  };
}
