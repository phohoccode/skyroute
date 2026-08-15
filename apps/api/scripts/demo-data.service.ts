import { In, type DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '../src/common/auth/authenticated-principal';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { RefreshTokenSession } from '../src/modules/auth/entities/refresh-token-session.entity';
import { PasswordHasherService } from '../src/modules/auth/services/password-hasher.service';
import { DroneModel } from '../src/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '../src/modules/drone-catalog/entities/drone-model.enums';
import { droneModelSeeds, seedDroneModels } from '../src/modules/drone-catalog/drone-model.seed';
import { FlightLogQualityStatus } from '../src/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '../src/modules/flight-logs/entities/flight-log.entity';
import { FlightLogsService } from '../src/modules/flight-logs/flight-logs.service';
import { FlightPlanTemplateMedia } from '../src/modules/flight-plan-templates/entities/flight-plan-template-media.entity';
import { FlightPlanTemplateRating } from '../src/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReport } from '../src/modules/flight-plan-templates/entities/flight-plan-template-report.entity';
import { FlightPlanTemplateReview } from '../src/modules/flight-plan-templates/entities/flight-plan-template-review.entity';
import {
  FlightPlanTemplateReportReason,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateVersion } from '../src/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplate } from '../src/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { SavedFlightPlanTemplate } from '../src/modules/flight-plan-templates/entities/saved-flight-plan-template.entity';
import { FlightPlanTemplateReportService } from '../src/modules/flight-plan-templates/flight-plan-template-report.service';
import { FlightPlanTemplateWaypointStore } from '../src/modules/flight-plan-templates/flight-plan-template-waypoint.store';
import { calculateTemplateRouteSummary } from '../src/modules/flight-plan-templates/template-route-summary';
import { FlightPlan } from '../src/modules/flight-plans/entities/flight-plan.entity';
import { FlightPlanStatus } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlanWaypointStore } from '../src/modules/flight-plans/flight-plan-waypoint.store';
import type { WaypointInputDto } from '../src/modules/flight-plans/dto/flight-plan.dto';
import { RestrictedZoneImportService } from '../src/modules/restricted-zones/restricted-zone-import.service';
import {
  restrictedZoneSeeds,
  seedRestrictedZones,
} from '../src/modules/restricted-zones/restricted-zone.seed';
import { seedSafetyRules } from '../src/modules/safety-rules/safety-rule.seed';
import { Battery } from '../src/modules/user-drones/entities/battery.entity';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import {
  BatteryStatus,
  UserDroneStatus,
} from '../src/modules/user-drones/entities/user-drone.enums';
import { User } from '../src/modules/users/entities/user.entity';
import { UserStatus } from '../src/modules/users/entities/user.enums';

import {
  DEMO_EMAIL_SUFFIX,
  DEMO_SESSION_ID,
  demoBatteries,
  demoDrones,
  demoManualLogs,
  demoPlans,
  demoTemplateSaves,
  demoTemplates,
  demoTemplateUses,
  demoUsers,
  type DemoBatteryKey,
  type DemoDroneKey,
  type DemoPlan,
  type DemoPlanKey,
  type DemoTemplateKey,
  type DemoUserKey,
  validateDemoManifest,
} from './demo-data.manifest';

type EnvironmentSource = Readonly<Record<string, string | undefined>>;

export type DemoSeedCounts = Readonly<{
  batteries: number;
  droneModels: number;
  flightLogs: number;
  flightPlans: number;
  ratings: number;
  reports: number;
  restrictedZones: number;
  reviews: number;
  safetyRuleSets: number;
  savedTemplates: number;
  templates: number;
  templateUses: number;
  templateVersions: number;
  userDrones: number;
  users: number;
}>;

export type DemoIntegrity = Readonly<{
  crossUserEquipmentViolations: number;
  duplicateRatings: number;
  duplicateSavedTemplates: number;
  invalidTemplateProvenance: number;
  orphanBatteries: number;
  orphanPlans: number;
  publishedTemplatesWithoutVersion: number;
  ratingsWithoutEligibility: number;
  reviewsWithoutRating: number;
}>;

export type DemoSeedSummary = Readonly<{
  counts: DemoSeedCounts;
  integrity: DemoIntegrity;
  referenceSeeds: Readonly<{
    droneModelsInserted: number;
    restrictedZonesInserted: number;
    restrictedZonesSkipped: number;
    safetyRulesInserted: number;
    safetyRulesSkipped: number;
  }>;
}>;

const passwordPolicy = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/;

export function assertDemoSeedAllowed(environment: EnvironmentSource): void {
  if (environment.NODE_ENV === 'production') {
    throw new Error('Demo seed is disabled when NODE_ENV=production.');
  }
  if (environment.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Set ALLOW_DEMO_SEED=true explicitly before running demo seed commands.');
  }
}

export function getDemoSeedPassword(environment: EnvironmentSource): string {
  const password = environment.DEMO_SEED_PASSWORD ?? '';
  if (!passwordPolicy.test(password)) {
    throw new Error(
      'DEMO_SEED_PASSWORD must contain 12-128 characters with upper, lower, number, and symbol.',
    );
  }
  return password;
}

function principal(user: User): AuthenticatedPrincipal {
  return { role: user.role, sessionId: DEMO_SESSION_ID, userId: user.id };
}

function waypointInput(plan: DemoPlan): readonly WaypointInputDto[] {
  return plan.waypoints.map((waypoint) => ({
    altitudeMeters: waypoint.altitudeMeters,
    hoverSeconds: waypoint.hoverSeconds,
    latitude: waypoint.latitude,
    longitude: waypoint.longitude,
    order: waypoint.order,
    speedMps: waypoint.speedMps,
    type: waypoint.type,
  }));
}

function recordMap<Key extends string, Value>(): Map<Key, Value> {
  return new Map<Key, Value>();
}

async function upsertUsers(
  manager: EntityManager,
  password: string,
  rounds: number,
): Promise<Map<DemoUserKey, User>> {
  const users = manager.getRepository(User);
  const passwordHasher = new PasswordHasherService({ rounds });
  const result = recordMap<DemoUserKey, User>();

  for (const item of demoUsers) {
    const existing = await users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .withDeleted()
      .where('user.email = :email', { email: item.email })
      .getOne();
    const user =
      existing ??
      users.create({
        archivedAt: null,
        deletedAt: null,
        email: item.email,
        lastLoginAt: null,
        passwordHash: await passwordHasher.hash(password),
      });
    if (existing !== null && !(await passwordHasher.verify(password, existing.passwordHash))) {
      user.passwordHash = await passwordHasher.hash(password);
    }
    user.archivedAt = null;
    user.deletedAt = null;
    user.displayName = item.displayName;
    user.role = item.role;
    user.status = UserStatus.ACTIVE;
    result.set(item.key, await users.save(user));
  }
  return result;
}

async function loadDemoModels(manager: EntityManager): Promise<Map<string, DroneModel>> {
  const repository = manager.getRepository(DroneModel);
  const models: DroneModel[] = [];
  for (const seed of droneModelSeeds) {
    const model = await repository.findOneBy({
      manufacturer: seed.manufacturer,
      modelName: seed.modelName,
      version: seed.version,
    });
    if (model === null) throw new Error(`Missing canonical demo model: ${seed.modelName}`);
    Object.assign(model, seed, {
      archivedAt: null,
      effectiveAt: model.effectiveAt ?? new Date('2026-01-01T00:00:00.000Z'),
      publishedAt: model.publishedAt ?? new Date('2026-01-01T00:00:00.000Z'),
      status: DroneModelStatus.ACTIVE,
    });
    models.push(await repository.save(model));
  }
  return new Map(models.map((model) => [model.modelName, model]));
}

async function upsertDrones(
  manager: EntityManager,
  users: ReadonlyMap<DemoUserKey, User>,
  models: ReadonlyMap<string, DroneModel>,
): Promise<Map<DemoDroneKey, UserDrone>> {
  const repository = manager.getRepository(UserDrone);
  const result = recordMap<DemoDroneKey, UserDrone>();
  for (const item of demoDrones) {
    const owner = users.get(item.ownerKey);
    const model = models.get(item.modelName);
    if (owner === undefined || model === undefined)
      throw new Error(`Missing demo drone dependency: ${item.key}`);
    const drone =
      (await repository.findOneBy({ ownerId: owner.id, displayName: item.displayName })) ??
      repository.create({ ownerId: owner.id, displayName: item.displayName });
    drone.archivedAt = null;
    drone.customSpecs = null;
    drone.droneModelId = model.id;
    drone.isCustomConfiguration = false;
    drone.status = UserDroneStatus.ACTIVE;
    result.set(item.key, await repository.save(drone));
  }
  return result;
}

async function upsertBatteries(
  manager: EntityManager,
  drones: ReadonlyMap<DemoDroneKey, UserDrone>,
): Promise<Map<DemoBatteryKey, Battery>> {
  const repository = manager.getRepository(Battery);
  const result = recordMap<DemoBatteryKey, Battery>();
  for (const item of demoBatteries) {
    const drone = drones.get(item.droneKey);
    if (drone === undefined) throw new Error(`Missing demo battery drone: ${item.key}`);
    const battery =
      (await repository.findOneBy({ userDroneId: drone.id, name: item.name })) ??
      repository.create({ userDroneId: drone.id, name: item.name });
    battery.archivedAt = null;
    battery.capacity = item.capacity.toFixed(3);
    battery.cycleCount = item.cycleCount;
    battery.healthPercent = item.healthPercent.toFixed(2);
    battery.status = BatteryStatus.ACTIVE;
    result.set(item.key, await repository.save(battery));
  }
  return result;
}

async function upsertPlans(
  manager: EntityManager,
  users: ReadonlyMap<DemoUserKey, User>,
  drones: ReadonlyMap<DemoDroneKey, UserDrone>,
  batteries: ReadonlyMap<DemoBatteryKey, Battery>,
): Promise<Map<DemoPlanKey, FlightPlan>> {
  const repository = manager.getRepository(FlightPlan);
  const waypointStore = new FlightPlanWaypointStore();
  const result = recordMap<DemoPlanKey, FlightPlan>();
  for (const item of demoPlans) {
    const owner = users.get(item.ownerKey);
    const drone = drones.get(item.droneKey);
    const battery = batteries.get(item.batteryKey);
    if (owner === undefined || drone === undefined || battery === undefined) {
      throw new Error(`Missing demo plan dependency: ${item.key}`);
    }
    const plan =
      (await repository.findOneBy({ ownerId: owner.id, name: item.name })) ??
      repository.create({ ownerId: owner.id, name: item.name });
    plan.archivedAt = null;
    plan.batteryId = battery.id;
    plan.readyAnalysisId = null;
    plan.readyAt = null;
    plan.readyInputHash = null;
    plan.readyRouteVersion = null;
    plan.readyRuleSetVersion = null;
    plan.readySafetyEvaluationId = null;
    plan.readySafetyStatus = null;
    plan.reservePercent = item.reservePercent.toFixed(2);
    plan.routeVersion = 1;
    plan.scheduledAt = new Date(item.scheduledAt);
    plan.sourceTemplateId = null;
    plan.sourceTemplateVersionId = null;
    plan.status = FlightPlanStatus.DRAFT;
    plan.userDroneId = drone.id;
    const saved = await repository.save(plan);
    await waypointStore.replace(manager, saved.id, waypointInput(item));
    result.set(item.key, saved);
  }
  return result;
}

async function upsertTemplateVersion(
  manager: EntityManager,
  template: FlightPlanTemplate,
  versionNumber: number,
  sourcePlan: FlightPlan,
  sourceDefinition: DemoPlan,
): Promise<FlightPlanTemplateVersion> {
  const versions = manager.getRepository(FlightPlanTemplateVersion);
  const summary = calculateTemplateRouteSummary(sourceDefinition.waypoints);
  const version =
    (await versions.findOneBy({ templateId: template.id, versionNumber })) ??
    versions.create({ templateId: template.id, versionNumber });
  version.centroidLatitude = summary.centroidLatitude.toFixed(7);
  version.centroidLongitude = summary.centroidLongitude.toFixed(7);
  version.reservePercent = sourcePlan.reservePercent;
  version.routeBounds = summary.routeBounds;
  version.routeDistanceMeters = summary.routeDistanceMeters.toFixed(3);
  version.routeDurationSeconds = summary.routeDurationSeconds.toFixed(3);
  version.sourceFlightPlanId = sourcePlan.id;
  version.waypointCount = summary.waypointCount;
  const saved = await versions.save(version);
  const waypointStore = new FlightPlanTemplateWaypointStore();
  await waypointStore.replace(manager, saved.id, waypointInput(sourceDefinition));
  for (const point of sourceDefinition.waypoints) {
    if (point.poi === undefined) continue;
    await manager.query(
      `UPDATE \`flight_plan_template_version_waypoints\`
          SET \`poi_type\` = ?, \`poi_title\` = ?, \`poi_description\` = ?
        WHERE \`version_id\` = ? AND \`order\` = ?`,
      [point.poi.type, point.poi.title, point.poi.description, saved.id, point.order],
    );
  }
  return saved;
}

async function upsertTemplates(
  manager: EntityManager,
  users: ReadonlyMap<DemoUserKey, User>,
  plans: ReadonlyMap<DemoPlanKey, FlightPlan>,
): Promise<
  Readonly<{
    templates: Map<DemoTemplateKey, FlightPlanTemplate>;
    versions: Map<DemoTemplateKey, FlightPlanTemplateVersion>;
  }>
> {
  const repository = manager.getRepository(FlightPlanTemplate);
  const templates = recordMap<DemoTemplateKey, FlightPlanTemplate>();
  const versions = recordMap<DemoTemplateKey, FlightPlanTemplateVersion>();
  for (const item of demoTemplates) {
    const owner = users.get(item.authorKey);
    const sourcePlan = plans.get(item.sourcePlanKey);
    const sourceDefinition = demoPlans.find((plan) => plan.key === item.sourcePlanKey);
    if (owner === undefined || sourcePlan === undefined || sourceDefinition === undefined) {
      throw new Error(`Missing demo template dependency: ${item.key}`);
    }
    const template =
      (await repository.findOneBy({ ownerId: owner.id, name: item.name })) ??
      repository.create({ ownerId: owner.id, name: item.name });
    template.archivedAt = null;
    template.category = item.category;
    template.coverMediaId = null;
    template.deletedAt = null;
    template.description = item.description;
    template.locality = item.locality;
    template.locationLabel = item.locationLabel;
    template.moderatedAt = null;
    template.moderatedByUserId = null;
    template.moderationReason = null;
    template.pendingVersionId = null;
    template.publishedAt =
      item.status === FlightPlanTemplateStatus.PUBLISHED
        ? new Date('2026-08-01T00:00:00.000Z')
        : null;
    template.region = item.region;
    template.sourceFlightPlanId = sourcePlan.id;
    template.status = item.status;
    template.currentVersionId = template.currentVersionId ?? null;
    const savedTemplate = await repository.save(template);
    const versionOne = await upsertTemplateVersion(
      manager,
      savedTemplate,
      1,
      sourcePlan,
      sourceDefinition,
    );
    let currentVersion = versionOne;
    if (item.key === 'vung-tau-lighthouse') {
      const secondSource = plans.get('vung-tau-sunrise');
      const secondDefinition = demoPlans.find((plan) => plan.key === 'vung-tau-sunrise');
      if (secondSource === undefined || secondDefinition === undefined)
        throw new Error('Missing demo V2 source');
      currentVersion = await upsertTemplateVersion(
        manager,
        savedTemplate,
        2,
        secondSource,
        secondDefinition,
      );
    }
    savedTemplate.currentVersionId = currentVersion.id;
    await repository.save(savedTemplate);
    templates.set(item.key, savedTemplate);
    versions.set(item.key, versionOne);
  }
  return { templates, versions };
}

async function linkTemplateUses(
  manager: EntityManager,
  plans: ReadonlyMap<DemoPlanKey, FlightPlan>,
  templates: ReadonlyMap<DemoTemplateKey, FlightPlanTemplate>,
  versions: ReadonlyMap<DemoTemplateKey, FlightPlanTemplateVersion>,
): Promise<void> {
  const repository = manager.getRepository(FlightPlan);
  for (const item of demoTemplateUses) {
    const plan = plans.get(item.consumerPlanKey);
    const template = templates.get(item.templateKey);
    const version = versions.get(item.templateKey);
    if (plan === undefined || template === undefined || version === undefined) {
      throw new Error(`Missing demo template-use dependency: ${item.templateKey}`);
    }
    plan.sourceTemplateId = template.id;
    plan.sourceTemplateVersionId = version.id;
    await repository.save(plan);
  }
}

async function upsertSavedTemplates(
  manager: EntityManager,
  users: ReadonlyMap<DemoUserKey, User>,
  templates: ReadonlyMap<DemoTemplateKey, FlightPlanTemplate>,
): Promise<void> {
  const repository = manager.getRepository(SavedFlightPlanTemplate);
  for (const item of demoTemplateSaves) {
    const user = users.get(item.userKey);
    const template = templates.get(item.templateKey);
    if (user === undefined || template === undefined)
      throw new Error('Missing demo saved-template dependency');
    if ((await repository.findOneBy({ userId: user.id, templateId: template.id })) === null) {
      await repository.save(repository.create({ userId: user.id, templateId: template.id }));
    }
  }
}

async function upsertManualLogs(
  dataSource: DataSource,
  users: ReadonlyMap<DemoUserKey, User>,
  plans: ReadonlyMap<DemoPlanKey, FlightPlan>,
): Promise<void> {
  const service = new FlightLogsService(dataSource);
  const repository = dataSource.getRepository(FlightLog);
  for (const item of demoManualLogs) {
    const owner = users.get(item.ownerKey);
    const plan = plans.get(item.planKey);
    if (owner === undefined || plan === undefined)
      throw new Error(`Missing demo log dependency: ${item.title}`);
    const existing = await repository.findOneBy({ ownerId: owner.id, title: item.title });
    const startedAt = new Date(item.startedAt);
    const endedAt = new Date(startedAt.getTime() + item.durationSeconds * 1_000);
    const input = {
      actualBatteryConsumedPercent: item.batteryStartPercent - item.batteryEndPercent,
      actualBatteryEndPercent: item.batteryEndPercent,
      actualBatteryStartPercent: item.batteryStartPercent,
      actualDistanceMeters: item.distanceMeters,
      actualDurationSeconds: item.durationSeconds,
      analysisId: null,
      endedAt: endedAt.toISOString(),
      flightPlanId: plan.id,
      notes: item.notes,
      startedAt: startedAt.toISOString(),
      title: item.title,
    } as const;
    if (existing === null) {
      await service.create(principal(owner), input);
    } else if (existing.qualityStatus === FlightLogQualityStatus.INCOMPLETE) {
      await service.update(principal(owner), existing.id, input);
    }
  }
}

async function upsertOpenReport(
  dataSource: DataSource,
  users: ReadonlyMap<DemoUserKey, User>,
  templates: ReadonlyMap<DemoTemplateKey, FlightPlanTemplate>,
): Promise<void> {
  const reporter = users.get('newcomer');
  const template = templates.get('da-lat-tea-hill');
  if (reporter === undefined || template === undefined)
    throw new Error('Missing demo report dependency');
  const existing = await dataSource.getRepository(FlightPlanTemplateReport).findOneBy({
    reporterUserId: reporter.id,
    status: FlightPlanTemplateReportStatus.OPEN,
    targetId: template.id,
  });
  if (existing === null) {
    await new FlightPlanTemplateReportService(dataSource).reportTemplate(
      principal(reporter),
      template.id,
      {
        details: 'Báo cáo demo để minh họa hàng đợi kiểm duyệt; nội dung chưa bị tự động ẩn.',
        reason: FlightPlanTemplateReportReason.MISLEADING_INFORMATION,
      },
    );
  }
}

async function countRows(
  manager: EntityManager,
  table: string,
  condition: string,
  parameters: readonly unknown[],
): Promise<number> {
  const rows = await manager.query<readonly Readonly<{ count: string | number }>[]>(
    `SELECT COUNT(*) AS \`count\` FROM \`${table}\` WHERE ${condition}`,
    [...parameters],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function inspectDemoData(
  dataSource: DataSource,
): Promise<Readonly<{ counts: DemoSeedCounts; integrity: DemoIntegrity }>> {
  const manager = dataSource.manager;
  const users = await manager
    .getRepository(User)
    .find({ where: { email: In(demoUsers.map((item) => item.email)) }, withDeleted: true });
  const userIds = users.map((user) => user.id);
  const placeholders = userIds.length === 0 ? 'NULL' : userIds.map(() => '?').join(', ');
  const templateRows = await manager.query<readonly Readonly<{ id: string | number }>[]>(
    `SELECT \`id\` FROM \`flight_plan_templates\` WHERE \`owner_id\` IN (${placeholders})`,
    userIds,
  );
  const templateIds = templateRows.map((row) => String(row.id));
  const templateCondition =
    templateIds.length === 0
      ? '1 = 0'
      : `\`template_id\` IN (${templateIds.map(() => '?').join(', ')})`;
  const templateParameters = templateIds;
  const counts: DemoSeedCounts = {
    batteries: await countRows(
      manager,
      'batteries',
      `\`user_drone_id\` IN (SELECT \`id\` FROM \`user_drones\` WHERE \`owner_id\` IN (${placeholders}))`,
      userIds,
    ),
    droneModels: await countRows(
      manager,
      'drone_models',
      `\`manufacturer\` = ? AND \`version\` = 1 AND \`model_name\` IN (${droneModelSeeds.map(() => '?').join(', ')})`,
      ['SkyRoute Demo', ...droneModelSeeds.map((seed) => seed.modelName)],
    ),
    flightLogs: await countRows(
      manager,
      'flight_logs',
      `\`owner_id\` IN (${placeholders})`,
      userIds,
    ),
    flightPlans: await countRows(
      manager,
      'flight_plans',
      `\`owner_id\` IN (${placeholders})`,
      userIds,
    ),
    ratings: await countRows(
      manager,
      'flight_plan_template_ratings',
      templateCondition,
      templateParameters,
    ),
    reports: await countRows(
      manager,
      'flight_plan_template_reports',
      templateCondition,
      templateParameters,
    ),
    restrictedZones: await countRows(
      manager,
      'restricted_zones',
      `\`source_name\` = ? AND \`source_version\` = 1 AND \`source_zone_id\` IN (${restrictedZoneSeeds.map(() => '?').join(', ')})`,
      ['SkyRoute Demo', ...restrictedZoneSeeds.map((seed) => seed.sourceZoneId)],
    ),
    reviews: await countRows(
      manager,
      'flight_plan_template_reviews',
      `\`rating_id\` IN (SELECT \`id\` FROM \`flight_plan_template_ratings\` WHERE ${templateCondition})`,
      templateParameters,
    ),
    safetyRuleSets: await countRows(manager, 'safety_rule_sets', '\`source\` = ?', ['MVP_SEED']),
    savedTemplates: await countRows(
      manager,
      'saved_flight_plan_templates',
      templateCondition,
      templateParameters,
    ),
    templates: templateIds.length,
    templateUses: await countRows(
      manager,
      'flight_plans',
      templateIds.length === 0
        ? '1 = 0'
        : `\`source_template_id\` IN (${templateIds.map(() => '?').join(', ')})`,
      templateIds,
    ),
    templateVersions: await countRows(
      manager,
      'flight_plan_template_versions',
      templateCondition,
      templateParameters,
    ),
    userDrones: await countRows(
      manager,
      'user_drones',
      `\`owner_id\` IN (${placeholders})`,
      userIds,
    ),
    users: users.length,
  };
  const scalar = async (sql: string, parameters: readonly unknown[]): Promise<number> => {
    const rows = await manager.query<readonly Readonly<{ count: string | number }>[]>(sql, [
      ...parameters,
    ]);
    return Number(rows[0]?.count ?? 0);
  };
  const integrity: DemoIntegrity = {
    crossUserEquipmentViolations: await scalar(
      `SELECT COUNT(*) AS count FROM flight_plans p INNER JOIN user_drones d ON d.id = p.user_drone_id INNER JOIN batteries b ON b.id = p.battery_id WHERE p.owner_id IN (${placeholders}) AND (d.owner_id <> p.owner_id OR b.user_drone_id <> p.user_drone_id)`,
      userIds,
    ),
    duplicateRatings: await scalar(
      'SELECT COUNT(*) AS count FROM (SELECT user_id, template_id FROM flight_plan_template_ratings GROUP BY user_id, template_id HAVING COUNT(*) > 1) duplicates',
      [],
    ),
    duplicateSavedTemplates: await scalar(
      'SELECT COUNT(*) AS count FROM (SELECT user_id, template_id FROM saved_flight_plan_templates GROUP BY user_id, template_id HAVING COUNT(*) > 1) duplicates',
      [],
    ),
    invalidTemplateProvenance: await scalar(
      `SELECT COUNT(*) AS count FROM flight_plans p INNER JOIN flight_plan_template_versions v ON v.id = p.source_template_version_id WHERE p.owner_id IN (${placeholders}) AND (p.source_template_id IS NULL OR v.template_id <> p.source_template_id)`,
      userIds,
    ),
    orphanBatteries: await scalar(
      `SELECT COUNT(*) AS count FROM batteries b LEFT JOIN user_drones d ON d.id = b.user_drone_id WHERE d.id IS NULL AND b.id IN (SELECT battery_id FROM flight_plans WHERE owner_id IN (${placeholders}))`,
      userIds,
    ),
    orphanPlans: await scalar(
      `SELECT COUNT(*) AS count FROM flight_plans p LEFT JOIN users u ON u.id = p.owner_id LEFT JOIN user_drones d ON d.id = p.user_drone_id LEFT JOIN batteries b ON b.id = p.battery_id WHERE p.owner_id IN (${placeholders}) AND (u.id IS NULL OR d.id IS NULL OR b.id IS NULL)`,
      userIds,
    ),
    publishedTemplatesWithoutVersion: await scalar(
      templateIds.length === 0
        ? 'SELECT 0 AS count'
        : `SELECT COUNT(*) AS count FROM flight_plan_templates WHERE id IN (${templateIds.map(() => '?').join(', ')}) AND status = 'PUBLISHED' AND current_version_id IS NULL`,
      templateIds,
    ),
    ratingsWithoutEligibility: await scalar(
      `SELECT COUNT(*) AS count FROM flight_plan_template_ratings r WHERE ${templateCondition} AND NOT EXISTS (SELECT 1 FROM flight_plans p INNER JOIN flight_logs l ON l.flight_plan_id = p.id AND l.quality_status = 'CONFIRMED' AND l.archived_at IS NULL WHERE p.owner_id = r.user_id AND p.source_template_id = r.template_id AND p.source_template_version_id = r.template_version_id)`,
      templateParameters,
    ),
    reviewsWithoutRating: await scalar(
      'SELECT COUNT(*) AS count FROM flight_plan_template_reviews review LEFT JOIN flight_plan_template_ratings rating ON rating.id = review.rating_id WHERE rating.id IS NULL',
      [],
    ),
  };
  return { counts, integrity };
}

export async function seedDemoData(
  dataSource: DataSource,
  environment: EnvironmentSource,
): Promise<DemoSeedSummary> {
  assertDemoSeedAllowed(environment);
  validateDemoManifest();
  const password = getDemoSeedPassword(environment);
  const rounds = Number(environment.PASSWORD_HASH_ROUNDS ?? 12);
  if (!Number.isInteger(rounds) || rounds < 10 || rounds > 15)
    throw new Error('Invalid PASSWORD_HASH_ROUNDS for demo seed.');

  const droneModelsInserted = await seedDroneModels(dataSource.getRepository(DroneModel));
  const restricted = await seedRestrictedZones(new RestrictedZoneImportService(dataSource));
  const safety = await seedSafetyRules(dataSource);

  const context = await dataSource.transaction(async (manager) => {
    const users = await upsertUsers(manager, password, rounds);
    const models = await loadDemoModels(manager);
    const drones = await upsertDrones(manager, users, models);
    const batteries = await upsertBatteries(manager, drones);
    const plans = await upsertPlans(manager, users, drones, batteries);
    const templateContext = await upsertTemplates(manager, users, plans);
    await linkTemplateUses(manager, plans, templateContext.templates, templateContext.versions);
    await upsertSavedTemplates(manager, users, templateContext.templates);
    return { plans, templates: templateContext.templates, users };
  });
  await upsertManualLogs(dataSource, context.users, context.plans);
  await upsertOpenReport(dataSource, context.users, context.templates);

  const inspected = await inspectDemoData(dataSource);
  if (Object.values(inspected.integrity).some((value) => value !== 0)) {
    throw new Error(`Demo seed integrity failed: ${JSON.stringify(inspected.integrity)}`);
  }
  return {
    ...inspected,
    referenceSeeds: {
      droneModelsInserted,
      restrictedZonesInserted: restricted.inserted,
      restrictedZonesSkipped: restricted.skipped,
      safetyRulesInserted: safety.inserted,
      safetyRulesSkipped: safety.skipped,
    },
  };
}

export async function cleanupDemoData(
  dataSource: DataSource,
  environment: EnvironmentSource,
): Promise<void> {
  assertDemoSeedAllowed(environment);
  await dataSource.transaction(async (manager) => {
    const users = await manager
      .getRepository(User)
      .find({ where: { email: In(demoUsers.map((item) => item.email)) }, withDeleted: true });
    const userIds = users.map((user) => user.id);
    if (userIds.length === 0) return;
    const templates = await manager
      .getRepository(FlightPlanTemplate)
      .find({ where: { ownerId: In(userIds) }, withDeleted: true });
    const templateIds = templates.map((template) => template.id);
    const plans = await manager.getRepository(FlightPlan).findBy({ ownerId: In(userIds) });
    const planIds = plans.map((plan) => plan.id);
    if (planIds.length > 0) {
      const analysisCount = await countRows(
        manager,
        'flight_analyses',
        `\`flight_plan_id\` IN (${planIds.map(() => '?').join(', ')})`,
        planIds,
      );
      if (analysisCount > 0)
        throw new Error(
          'Demo cleanup stopped: demo plans have Analysis records. Archive or remove them through canonical flows first.',
        );
    }
    if (templateIds.length > 0) {
      const mediaCount = await manager
        .getRepository(FlightPlanTemplateMedia)
        .countBy({ templateId: In(templateIds) });
      if (mediaCount > 0)
        throw new Error(
          'Demo cleanup stopped: demo templates have media objects. Remove them through the media service first.',
        );
    }
    const logs =
      planIds.length === 0
        ? []
        : await manager.getRepository(FlightLog).findBy({ flightPlanId: In(planIds) });
    const logIds = logs.map((log) => log.id);
    if (logIds.length > 0) {
      const sourceCount = await countRows(
        manager,
        'flight_log_source_files',
        `\`flight_log_id\` IN (${logIds.map(() => '?').join(', ')})`,
        logIds,
      );
      if (sourceCount > 0)
        throw new Error(
          'Demo cleanup stopped: demo logs have stored source files. Remove them through the storage flow first.',
        );
    }

    if (templateIds.length > 0) {
      const reports = await manager
        .getRepository(FlightPlanTemplateReport)
        .findBy({ templateId: In(templateIds) });
      if (reports.length > 0)
        await manager
          .getRepository(FlightPlanTemplateReport)
          .delete({ id: In(reports.map((report) => report.id)) });
      const ratings = await manager
        .getRepository(FlightPlanTemplateRating)
        .findBy({ templateId: In(templateIds) });
      const ratingIds = ratings.map((rating) => rating.id);
      if (ratingIds.length > 0)
        await manager.getRepository(FlightPlanTemplateReview).delete({ ratingId: In(ratingIds) });
      if (ratings.length > 0)
        await manager.getRepository(FlightPlanTemplateRating).delete({ id: In(ratingIds) });
      await manager.getRepository(SavedFlightPlanTemplate).delete({ templateId: In(templateIds) });
    }
    await manager.getRepository(FlightPlanTemplateReport).delete({ reporterUserId: In(userIds) });
    if (planIds.length > 0) {
      await manager
        .getRepository(FlightPlan)
        .update({ id: In(planIds) }, { sourceTemplateId: null, sourceTemplateVersionId: null });
    }
    if (templateIds.length > 0) {
      await manager
        .getRepository(FlightPlanTemplate)
        .update({ id: In(templateIds) }, { currentVersionId: null, pendingVersionId: null });
      const versions = await manager
        .getRepository(FlightPlanTemplateVersion)
        .findBy({ templateId: In(templateIds) });
      const versionIds = versions.map((version) => version.id);
      if (versionIds.length > 0) {
        await manager.query(
          `DELETE FROM \`flight_plan_template_version_waypoints\` WHERE \`version_id\` IN (${versionIds.map(() => '?').join(', ')})`,
          versionIds,
        );
        await manager.getRepository(FlightPlanTemplateVersion).delete({ id: In(versionIds) });
      }
      await manager.getRepository(FlightPlanTemplate).delete({ id: In(templateIds) });
    }
    if (logIds.length > 0) {
      await manager.query(
        `DELETE FROM \`prediction_metrics\` WHERE \`flight_log_id\` IN (${logIds.map(() => '?').join(', ')})`,
        logIds,
      );
      await manager.query(
        `DELETE FROM \`flight_log_processing_runs\` WHERE \`flight_log_id\` IN (${logIds.map(() => '?').join(', ')})`,
        logIds,
      );
      await manager.query(
        `DELETE FROM \`flight_log_samples\` WHERE \`flight_log_id\` IN (${logIds.map(() => '?').join(', ')})`,
        logIds,
      );
      await manager.getRepository(FlightLog).delete({ id: In(logIds) });
    }
    if (planIds.length > 0) {
      await manager.query(
        `DELETE FROM \`waypoints\` WHERE \`flight_plan_id\` IN (${planIds.map(() => '?').join(', ')})`,
        planIds,
      );
      await manager.getRepository(FlightPlan).delete({ id: In(planIds) });
    }
    const drones = await manager.getRepository(UserDrone).findBy({ ownerId: In(userIds) });
    const droneIds = drones.map((drone) => drone.id);
    if (droneIds.length > 0)
      await manager.getRepository(Battery).delete({ userDroneId: In(droneIds) });
    if (drones.length > 0) await manager.getRepository(UserDrone).delete({ id: In(droneIds) });
    await manager.getRepository(RefreshTokenSession).delete({ userId: In(userIds) });
    await manager.getRepository(AuditLog).delete({ actorUserId: In(userIds) });
    await manager.getRepository(User).delete({ id: In(userIds) });
  });
}

export function isDemoEmail(email: string): boolean {
  return email.endsWith(DEMO_EMAIL_SUFFIX);
}

export const demoNonSeededDomains = Object.freeze({
  analysis: 'NOT_SEEDED: must be produced by the canonical provider/worker pipeline',
  confirmedUsage: 'NOT_SEEDED: requires a completed canonical Analysis before log confirmation',
  media: 'NOT_SEEDED: no repository-owned image assets are available',
  ratingsAndReviews: 'NOT_SEEDED: eligibility requires confirmed usage',
  redisJobs: 'NOT_SEEDED: operational queue history is runtime infrastructure',
  csvUploads: 'NOT_SEEDED: provenance requires the quarantine, scan, and parser pipeline',
});
