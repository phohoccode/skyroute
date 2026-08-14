import type { MigrationInterface, QueryRunner } from 'typeorm';

const existingActions = [
  'USER_STATUS_CHANGED',
  'USER_LOCKED',
  'USER_UNLOCKED',
  'USER_ARCHIVED',
  'DRONE_MODEL_DRAFT_CREATED',
  'DRONE_MODEL_CREATED',
  'DRONE_MODEL_DRAFT_UPDATED',
  'DRONE_MODEL_VERSION_CREATED',
  'DRONE_MODEL_VERSION_PUBLISHED',
  'DRONE_MODEL_ARCHIVED',
  'RESTRICTED_ZONE_CREATED',
  'RESTRICTED_ZONE_UPDATED',
  'RESTRICTED_ZONE_DRAFT_CREATED',
  'RESTRICTED_ZONE_DRAFT_UPDATED',
  'RESTRICTED_ZONE_PUBLISHED',
  'RESTRICTED_ZONE_VERSION_CREATED',
  'RESTRICTED_ZONE_ARCHIVED',
  'RESTRICTED_ZONE_IMPORTED',
  'SAFETY_RULE_DRAFT_CREATED',
  'SAFETY_RULE_DRAFT_UPDATED',
  'SAFETY_RULE_VERSION_CREATED',
  'SAFETY_RULE_PUBLISHED',
  'SAFETY_RULE_VERSION_PUBLISHED',
  'SAFETY_RULE_ARCHIVED',
] as const;

const moderationActions = [
  'FLIGHT_PLAN_TEMPLATE_HIDDEN',
  'FLIGHT_PLAN_TEMPLATE_RESTORED',
  'FLIGHT_PLAN_TEMPLATE_REVIEW_HIDDEN',
  'FLIGHT_PLAN_TEMPLATE_REVIEW_RESTORED',
  'FLIGHT_PLAN_TEMPLATE_REVIEW_REMOVED',
  'FLIGHT_PLAN_TEMPLATE_REPORT_DISMISSED',
] as const;

const existingEntityTypes = [
  'USER',
  'DRONE_MODEL',
  'RESTRICTED_ZONE',
  'SAFETY_RULE',
  'SAFETY_RULE_SET',
] as const;

const moderationEntityTypes = [
  'FLIGHT_PLAN_TEMPLATE',
  'FLIGHT_PLAN_TEMPLATE_REVIEW',
  'FLIGHT_PLAN_TEMPLATE_REPORT',
] as const;

function enumSql(values: readonly string[]): string {
  return values.map((value) => `'${value}'`).join(',');
}

export class ExtendAuditForTemplateModeration1784563000000 implements MigrationInterface {
  public readonly name = 'ExtendAuditForTemplateModeration1784563000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`audit_logs\`
        MODIFY COLUMN \`action\` ENUM(${enumSql([...existingActions, ...moderationActions])}) NOT NULL,
        MODIFY COLUMN \`entity_type\` ENUM(${enumSql([...existingEntityTypes, ...moderationEntityTypes])}) NOT NULL,
        MODIFY COLUMN \`parent_entity_type\` ENUM(${enumSql([...existingEntityTypes, ...moderationEntityTypes])}) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      `SELECT COUNT(*) AS \`count\` FROM \`audit_logs\`
       WHERE \`action\` IN (${enumSql(moderationActions)})
          OR \`entity_type\` IN (${enumSql(moderationEntityTypes)})
          OR \`parent_entity_type\` IN (${enumSql(moderationEntityTypes)})`,
    )) as readonly Readonly<{ count: string | number }>[];
    if (Number(rows[0]?.count ?? 0) > 0) {
      throw new Error('Cannot narrow audit enums while template moderation audit records exist');
    }
    await queryRunner.query(`
      ALTER TABLE \`audit_logs\`
        MODIFY COLUMN \`action\` ENUM(${enumSql(existingActions)}) NOT NULL,
        MODIFY COLUMN \`entity_type\` ENUM(${enumSql(existingEntityTypes)}) NOT NULL,
        MODIFY COLUMN \`parent_entity_type\` ENUM(${enumSql(existingEntityTypes)}) NULL
    `);
  }
}
