import { AuditAction, AuditEntityType } from './entities/audit-log.enums';

export type AuditActionDefinition = Readonly<{
  action: AuditAction;
  entityType: AuditEntityType;
  requiresSnapshots: boolean;
  requiresTransaction: true;
}>;

const definitions: readonly AuditActionDefinition[] = [
  { action: AuditAction.USER_STATUS_CHANGED, entityType: AuditEntityType.USER },
  { action: AuditAction.USER_LOCKED, entityType: AuditEntityType.USER },
  { action: AuditAction.USER_UNLOCKED, entityType: AuditEntityType.USER },
  { action: AuditAction.USER_ARCHIVED, entityType: AuditEntityType.USER },
  { action: AuditAction.DRONE_MODEL_DRAFT_CREATED, entityType: AuditEntityType.DRONE_MODEL },
  { action: AuditAction.DRONE_MODEL_CREATED, entityType: AuditEntityType.DRONE_MODEL },
  { action: AuditAction.DRONE_MODEL_DRAFT_UPDATED, entityType: AuditEntityType.DRONE_MODEL },
  { action: AuditAction.DRONE_MODEL_VERSION_CREATED, entityType: AuditEntityType.DRONE_MODEL },
  { action: AuditAction.DRONE_MODEL_VERSION_PUBLISHED, entityType: AuditEntityType.DRONE_MODEL },
  { action: AuditAction.DRONE_MODEL_ARCHIVED, entityType: AuditEntityType.DRONE_MODEL },
  { action: AuditAction.RESTRICTED_ZONE_CREATED, entityType: AuditEntityType.RESTRICTED_ZONE },
  { action: AuditAction.RESTRICTED_ZONE_UPDATED, entityType: AuditEntityType.RESTRICTED_ZONE },
  {
    action: AuditAction.RESTRICTED_ZONE_DRAFT_CREATED,
    entityType: AuditEntityType.RESTRICTED_ZONE,
  },
  {
    action: AuditAction.RESTRICTED_ZONE_DRAFT_UPDATED,
    entityType: AuditEntityType.RESTRICTED_ZONE,
  },
  { action: AuditAction.RESTRICTED_ZONE_PUBLISHED, entityType: AuditEntityType.RESTRICTED_ZONE },
  {
    action: AuditAction.RESTRICTED_ZONE_VERSION_CREATED,
    entityType: AuditEntityType.RESTRICTED_ZONE,
  },
  { action: AuditAction.RESTRICTED_ZONE_ARCHIVED, entityType: AuditEntityType.RESTRICTED_ZONE },
  { action: AuditAction.RESTRICTED_ZONE_IMPORTED, entityType: AuditEntityType.RESTRICTED_ZONE },
  { action: AuditAction.SAFETY_RULE_DRAFT_CREATED, entityType: AuditEntityType.SAFETY_RULE_SET },
  {
    action: AuditAction.SAFETY_RULE_DRAFT_UPDATED,
    entityType: AuditEntityType.SAFETY_RULE_SET,
  },
  {
    action: AuditAction.SAFETY_RULE_VERSION_CREATED,
    entityType: AuditEntityType.SAFETY_RULE_SET,
  },
  { action: AuditAction.SAFETY_RULE_PUBLISHED, entityType: AuditEntityType.SAFETY_RULE_SET },
  {
    action: AuditAction.SAFETY_RULE_VERSION_PUBLISHED,
    entityType: AuditEntityType.SAFETY_RULE_SET,
  },
  { action: AuditAction.SAFETY_RULE_ARCHIVED, entityType: AuditEntityType.SAFETY_RULE_SET },
  {
    action: AuditAction.FLIGHT_PLAN_TEMPLATE_HIDDEN,
    entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE,
  },
  {
    action: AuditAction.FLIGHT_PLAN_TEMPLATE_RESTORED,
    entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE,
  },
  {
    action: AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_HIDDEN,
    entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE_REVIEW,
  },
  {
    action: AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_RESTORED,
    entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE_REVIEW,
  },
  {
    action: AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_REMOVED,
    entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE_REVIEW,
  },
  {
    action: AuditAction.FLIGHT_PLAN_TEMPLATE_REPORT_DISMISSED,
    entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE_REPORT,
  },
].map((definition) => ({ ...definition, requiresSnapshots: true, requiresTransaction: true }));

export const auditActionCatalog = new Map(
  definitions.map((definition) => [definition.action, definition]),
);

export function getAuditActionDefinition(action: AuditAction): AuditActionDefinition {
  const definition = auditActionCatalog.get(action);
  if (definition === undefined) {
    throw new Error(`Audit action is not registered: ${action}`);
  }

  return definition;
}
