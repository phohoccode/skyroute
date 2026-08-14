import type { QueryClient, QueryKey } from '@tanstack/react-query';

import { flightPlanTemplateQueryKeys } from '../api/flight-plan-template-api';

function invalidate(queryClient: QueryClient, queryKeys: readonly QueryKey[]): Promise<void> {
  return Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(
    () => undefined,
  );
}

const templateListKeys = [
  flightPlanTemplateQueryKeys.publicAll,
  flightPlanTemplateQueryKeys.mineAll,
  flightPlanTemplateQueryKeys.savedAll,
  flightPlanTemplateQueryKeys.usedAll,
] as const;

export function invalidateTemplateCreated(queryClient: QueryClient): Promise<void> {
  return invalidate(queryClient, [flightPlanTemplateQueryKeys.mineAll]);
}

export function invalidateTemplateSave(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    flightPlanTemplateQueryKeys.publicAll,
    flightPlanTemplateQueryKeys.savedAll,
    flightPlanTemplateQueryKeys.detail(templateId),
  ]);
}

export function invalidateTemplateUse(queryClient: QueryClient, templateId: string): Promise<void> {
  return invalidate(queryClient, [
    ...templateListKeys,
    flightPlanTemplateQueryKeys.detail(templateId),
  ]);
}

export function invalidateTemplateConfirmedFlightMetrics(queryClient: QueryClient): Promise<void> {
  return invalidate(queryClient, [
    ...templateListKeys,
    flightPlanTemplateQueryKeys.details,
    flightPlanTemplateQueryKeys.versionsAll,
    flightPlanTemplateQueryKeys.reviewsAll,
  ]);
}

export function invalidateTemplateMetadata(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    ...templateListKeys,
    flightPlanTemplateQueryKeys.detail(templateId),
  ]);
}

export const invalidateTemplateLifecycle = invalidateTemplateMetadata;

export function invalidateTemplateRating(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    ...templateListKeys,
    flightPlanTemplateQueryKeys.detail(templateId),
    flightPlanTemplateQueryKeys.reviewsAll,
  ]);
}

export function invalidateTemplateReview(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    ...templateListKeys,
    flightPlanTemplateQueryKeys.detail(templateId),
    flightPlanTemplateQueryKeys.reviewsAll,
  ]);
}

export function invalidateTemplateMediaDetail(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    flightPlanTemplateQueryKeys.mineAll,
    flightPlanTemplateQueryKeys.detail(templateId),
  ]);
}

export function invalidateTemplateMediaPresentation(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    flightPlanTemplateQueryKeys.publicAll,
    flightPlanTemplateQueryKeys.mineAll,
    flightPlanTemplateQueryKeys.savedAll,
    flightPlanTemplateQueryKeys.detail(templateId),
  ]);
}

export function invalidateTemplateVersionDraft(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [flightPlanTemplateQueryKeys.versions(templateId)]);
}

export function invalidateTemplateWaypointPoi(
  queryClient: QueryClient,
  templateId: string,
  versionId: string,
): Promise<void> {
  return invalidate(queryClient, [
    flightPlanTemplateQueryKeys.version(templateId, versionId),
    flightPlanTemplateQueryKeys.versions(templateId),
  ]);
}

export function invalidateTemplateVersionPublished(
  queryClient: QueryClient,
  templateId: string,
): Promise<void> {
  return invalidate(queryClient, [
    ...templateListKeys,
    flightPlanTemplateQueryKeys.detail(templateId),
    flightPlanTemplateQueryKeys.versions(templateId),
  ]);
}
