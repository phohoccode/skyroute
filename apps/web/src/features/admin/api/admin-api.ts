import { ApiClientError, JSON_REQUEST_HEADERS } from '@web/features/auth/api/api-client';
import type { RequestWithSession } from '@web/features/auth/api/api-client';

export type AdminUserStatus = 'ACTIVE' | 'ARCHIVED' | 'LOCKED';
export type AdminUser = Readonly<{
  archivedAt: string | null;
  createdAt: string;
  displayName: string;
  email: string;
  id: string;
  role: 'ADMIN' | 'USER';
  status: AdminUserStatus;
  updatedAt: string;
}>;

export type AdminDroneModelStatus = 'ACTIVE' | 'ARCHIVED' | 'DRAFT';
export type AdminDroneModel = Readonly<{
  archivedAt: string | null;
  createdAt: string;
  cruiseSpeedMps: string;
  effectiveAt: string | null;
  id: string;
  manufacturer: string;
  maxSpeedMps: string;
  maxWindSpeedMps: string;
  modelName: string;
  nominalFlightMinutes: string;
  publishedAt: string | null;
  status: AdminDroneModelStatus;
  updatedAt: string;
  version: number;
  weightKg: string;
}>;

export type Page<T> = Readonly<{
  items: readonly T[];
  page: number;
  pageSize: number;
  total: number;
}>;

export type AdminTemplateReport = Readonly<{
  id: string;
  targetType: 'REVIEW' | 'TEMPLATE';
  targetId: string;
  targetAvailable: boolean;
  targetName: string | null;
  targetStatus: 'ARCHIVED' | 'DRAFT' | 'HIDDEN' | 'PUBLISHED' | 'REMOVED' | 'VISIBLE' | null;
  targetChanged: boolean;
  targetUpdatedAt: string | null;
  reason: string;
  status: 'DISMISSED' | 'OPEN' | 'RESOLVED';
  reporter: Readonly<{ id: string; displayName: string }>;
  details: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolutionAction: string | null;
  resolutionReason: string | null;
  moderatorNote: string | null;
  openReportCount: number;
}>;

export type AuditResult = 'DENIED' | 'FAILED' | 'SUCCEEDED';
export type AuditEntityType =
  | 'DRONE_MODEL'
  | 'FLIGHT_PLAN_TEMPLATE'
  | 'FLIGHT_PLAN_TEMPLATE_REPORT'
  | 'FLIGHT_PLAN_TEMPLATE_REVIEW'
  | 'RESTRICTED_ZONE'
  | 'SAFETY_RULE'
  | 'SAFETY_RULE_SET'
  | 'USER';
export type AuditSnapshotSummary = Readonly<{
  isPresent: boolean;
  isTruncated: boolean;
  originalSize: number;
  storedSize: number;
}>;
export type AuditActor = Readonly<{
  id: string;
  identifier: string;
  role: 'ADMIN' | 'USER';
  status: AdminUserStatus;
}>;
export type AuditListItem = Readonly<{
  action: string;
  actor: AuditActor;
  changedFields: readonly string[];
  entityId: string;
  entityType: AuditEntityType;
  id: string;
  method: string | null;
  occurredAt: string;
  path: string | null;
  requestId: string | null;
  result: AuditResult;
  snapshots: Readonly<{ after: AuditSnapshotSummary; before: AuditSnapshotSummary }>;
}>;
export type AuditDiffItem = Readonly<{
  after: unknown;
  before: unknown;
  changeType: 'ADDED' | 'CHANGED' | 'REMOVED';
  displayLabel: string;
  path: string;
  redacted: boolean;
}>;
export type AuditDetail = AuditListItem &
  Readonly<{
    after: unknown;
    before: unknown;
    createdAt: string;
    diff: readonly AuditDiffItem[];
    metadata: unknown;
    metadataVersion: string;
    parentEntityId: string | null;
    parentEntityType: AuditEntityType | null;
    redaction: Readonly<{ applied: boolean; paths: readonly string[] }>;
  }>;
export type AuditOptions = Readonly<{
  actions: readonly string[];
  entityTypes: readonly AuditEntityType[];
  modules: readonly string[];
  results: readonly AuditResult[];
}>;
export type ProviderComponentStatus = 'DEGRADED' | 'DOWN' | 'UNKNOWN' | 'UP';
export type ProviderStatusResponse = Readonly<{
  components: readonly Readonly<{
    key: string;
    label: string;
    latencyMs: number | null;
    lastSuccessfulCheck: string | null;
    message: string;
    providerFreshness?: string;
    queueCounts?: Readonly<{ active: number; delayed: number; failed: number; waiting: number }>;
    scannerAssurance?: 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE';
    scannerEngineVersion?: string | null;
    scannerSignatureVersion?: string | null;
    status: ProviderComponentStatus;
  }>[];
  generatedAt: string;
  overallStatus: ProviderComponentStatus;
  policyVersion: string;
}>;
export type AdminOperationsResponse = Readonly<{
  alerts: readonly Readonly<{
    code: string;
    component: string;
    firstSeenAt: string;
    lastSeenAt: string;
    occurrenceCount: number;
    resolvedAt: string | null;
    runbookKey: string;
    severity: 'CRITICAL' | 'INFO' | 'WARNING';
    state: 'ACTIVE' | 'RESOLVED';
    summary: string;
  }>[];
  deadLetters: Readonly<{
    count: number;
    items: readonly Readonly<{
      id: string;
      payload: Readonly<{
        correlationId: string | null;
        errorCode: string;
        failedAt: string;
        jobName: string;
        queue: string;
        replayable: boolean;
        sourceJobId: string;
      }>;
    }>[];
  }>;
  errors: readonly Readonly<{
    category: string;
    component: string;
    correlationId: string | null;
    count: number;
    errorCode: string;
    fingerprint: string;
    firstSeenAt: string;
    lastSeenAt: string;
    severity: 'ERROR' | 'WARNING';
  }>[];
  generatedAt: string;
  metrics: readonly Readonly<{
    count: number;
    labels: Readonly<Record<string, string>>;
    maximum: number;
    name: string;
    total: number;
  }>[];
  providers: ProviderStatusResponse;
  queues: readonly Readonly<{
    counts: Readonly<{
      active: number;
      completed: number;
      delayed: number;
      failed: number;
      waiting: number;
    }> | null;
    jobName: string;
    name: string;
    status: 'DOWN' | 'UP';
  }>[];
  readiness: Readonly<{
    components: readonly Readonly<{
      code: string;
      key: string;
      lastFailureAt: string | null;
      lastSuccessAt: string | null;
      latencyMs: number | null;
      message: string;
      required: boolean;
      status: ProviderComponentStatus;
    }>[];
    status: 'NOT_READY' | 'READY';
    timestamp: string;
  }>;
}>;

export type DroneModelInput = Readonly<{
  cruiseSpeedMps: number;
  manufacturer: string;
  maxSpeedMps: number;
  maxWindSpeedMps: number;
  modelName: string;
  nominalFlightMinutes: number;
  version: number;
  weightKg: number;
}>;
export type BulkCreateDroneModelsResult = Readonly<{
  createdCount: number;
  items: readonly AdminDroneModel[];
}>;

export type RestrictedZonePosition = readonly [number, number];
export type RestrictedZoneGeometry =
  | Readonly<{
      type: 'Polygon';
      coordinates: readonly (readonly RestrictedZonePosition[])[];
    }>
  | Readonly<{
      type: 'MultiPolygon';
      coordinates: readonly (readonly (readonly RestrictedZonePosition[])[])[];
    }>;
export type RestrictedZoneSummary = Readonly<{
  areaSquareMeters: number;
  bbox: readonly [number, number, number, number];
  centroid: readonly [number, number];
  geometryHash: string;
  polygonCount: number;
  ringCount: number;
  srid: 4326;
  type: 'MultiPolygon';
  validatorVersion: string;
  vertexCount: number;
}>;
export type AdminRestrictedZoneStatus = 'ACTIVE' | 'ARCHIVED' | 'DRAFT';
export type AdminRestrictedZone = Readonly<{
  altitudeCeilingM: number | null;
  altitudeFloorM: number | null;
  archivedAt: string | null;
  code: string;
  createdAt: string;
  description: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  geometry?: RestrictedZoneGeometry;
  geometryHash: string;
  geometrySummary: RestrictedZoneSummary;
  id: string;
  metadataVersion: string;
  name: string;
  publishedAt: string | null;
  restrictionType: 'PROHIBITED' | 'WARNING';
  rowVersion: number;
  severity: 'CRITICAL' | 'INFO' | 'WARNING';
  source: string;
  sourceReference: string | null;
  status: AdminRestrictedZoneStatus;
  updatedAt: string;
  version: number;
}>;
export type RestrictedZoneInput = Readonly<{
  altitudeCeilingM: number | null;
  altitudeFloorM: number | null;
  code: string;
  description: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  geometry: RestrictedZoneGeometry;
  name: string;
  restrictionType: 'PROHIBITED' | 'WARNING';
  severity: 'CRITICAL' | 'INFO' | 'WARNING';
  source: string;
  sourceReference: string | null;
  version: number;
}>;
export type RestrictedZonePreview = Readonly<{
  errors: readonly Readonly<{ code: string; message: string; path: string }>[];
  normalizedGeometry: RestrictedZoneGeometry | null;
  overlaps: Readonly<{
    duplicateVersion: boolean;
    exactGeometry: boolean;
    intersections: readonly Readonly<{
      code: string;
      exact: boolean;
      id: string;
      name: string;
      status: string;
      version: number;
    }>[];
  }>;
  summary: RestrictedZoneSummary | null;
  valid: boolean;
  warnings: readonly Readonly<{ code: string; message: string; path: string }>[];
}>;
export type RestrictedZoneImportPreview = Readonly<{
  featureCount: number;
  importable: boolean;
  previewHash: string;
  results: readonly Readonly<{
    importable: boolean;
    index: number;
    overlaps: RestrictedZonePreview['overlaps'] | null;
    proposed: RestrictedZoneInput;
    validation: Omit<RestrictedZonePreview, 'overlaps'>;
  }>[];
}>;

export type AdminSafetyRuleStatus = 'ARCHIVED' | 'DRAFT' | 'PUBLISHED';
export type AdminSafetyFindingCatalogItem = Readonly<{
  blocksReady: boolean;
  category: SafetyRuleCategory;
  code: string;
  defaultReasonCode: string;
  producer: 'BATTERY_ESTIMATION' | 'RESTRICTED_ZONE' | 'TERRAIN' | 'WEATHER';
  scoringEligible: boolean;
  status: 'ACTIVE' | 'DEPRECATED';
}>;
export type AdminSafetyFindingCatalog = Readonly<{
  items: readonly AdminSafetyFindingCatalogItem[];
  schemaVersion: string;
}>;
export type SafetyRuleCategory =
  'BATTERY' | 'DATA_QUALITY' | 'RESTRICTED_ZONE' | 'SYSTEM' | 'TERRAIN' | 'WEATHER';
export type SafetyRulePenaltyScaling =
  | Readonly<{ mode: 'FIXED' }>
  | Readonly<{ lowerBound: number; mode: 'LINEAR_RATIO'; upperBound: number }>
  | Readonly<{
      mode: 'TIERED';
      tiers: readonly Readonly<{ minimum: number; points: number }>[];
    }>
  | Readonly<{ maximumOccurrences: number; mode: 'COUNT_CAPPED' }>
  | Readonly<{ mode: 'DATA_QUALITY' }>;
export type SafetyRuleCondition =
  | Readonly<{
      evaluator:
        | 'BATTERY_CAPACITY'
        | 'BATTERY_RETURN_RESERVE'
        | 'RESTRICTED_ZONE_PROHIBITED_INTERSECTION'
        | 'WEATHER_GUST_LIMIT'
        | 'WEATHER_SUSTAINED_WIND_LIMIT';
      schemaVersion: string;
    }>
  | Readonly<{
      aggregation: 'COUNT_CAPPED' | 'MAXIMUM' | 'SUM_CAPPED';
      basePenalty: number;
      evaluator: 'BATTERY_CONFIDENCE' | 'FINDING_CODE';
      findingCodes?: readonly string[];
      maximumPenalty: number;
      scaling: SafetyRulePenaltyScaling;
      schemaVersion: string;
    }>;
export type SafetyRuleInput = Readonly<{
  category: SafetyRuleCategory;
  code: string;
  condition: SafetyRuleCondition;
  enabled: boolean;
  evaluationOrder: number;
  evidenceRequired: readonly (
    'location' | 'measuredValue' | 'sourceVersion' | 'thresholdValue' | 'timeline'
  )[];
  isBlocker: boolean;
  message: string;
  reasonCode: string;
  recommendation: string;
  severity: 'CRITICAL' | 'INFO' | 'WARNING';
  type: 'DATA_QUALITY' | 'HARD_BLOCKER' | 'NON_BLOCKING' | 'SCORE_PENALTY';
}>;
export type SafetyRulePolicyInput = Readonly<{
  baseScore: number;
  categoryCaps: Readonly<Record<SafetyRuleCategory, number>>;
  minimumConfidence: number;
  minimumScore: number;
}>;
export type SafetyRuleDraftInput = Readonly<{
  confidencePolicyVersion: string;
  description: string;
  displayName: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  policyConfig: SafetyRulePolicyInput;
  rules: readonly SafetyRuleInput[];
  schemaVersion: string;
  scoreFormulaVersion: string;
  statusPolicyVersion: string;
  version: string;
}>;
export type AdminSafetyRuleSet = SafetyRuleDraftInput &
  Readonly<{
    archivedAt: string | null;
    canonicalHash: string;
    counts: Readonly<{
      blockerCount: number;
      enabledCount: number;
      penaltyCount: number;
      ruleCount: number;
    }>;
    createdAt: string;
    id: string;
    key: string;
    publishedAt: string | null;
    revision: number;
    rules?: readonly SafetyRuleInput[];
    source: string;
    sourceRuleSetId: string | null;
    sourceVersion: string | null;
    status: AdminSafetyRuleStatus;
    updatedAt: string;
  }>;
export type SafetyRulePreview = Readonly<{
  baseVersion: string | null;
  diff: Readonly<{
    addedRules: readonly string[];
    changedRules: readonly string[];
    items: readonly Readonly<{
      after: unknown;
      before: unknown;
      changeType: 'ADDED' | 'CHANGED' | 'REMOVED';
      impact: 'HIGH' | 'LOW' | 'MEDIUM';
      path: string;
      warning: string | null;
    }>[];
    removedRules: readonly string[];
  }>;
  previewHash: string | null;
  validation: Readonly<{
    errors: readonly Readonly<{ code: string; message: string; path: string }>[];
    publishable: boolean;
    valid: boolean;
    warnings: readonly Readonly<{ code: string; message: string; path: string }>[];
  }>;
}>;

export const adminKeys = {
  all: ['admin'] as const,
  users: () => ['admin', 'users'] as const,
  userList: (query: string) => ['admin', 'users', 'list', query] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
  models: () => ['admin', 'drone-models'] as const,
  modelList: (query: string) => ['admin', 'drone-models', 'list', query] as const,
  model: (id: string) => ['admin', 'drone-models', 'detail', id] as const,
  zones: () => ['admin', 'restricted-zones'] as const,
  zoneList: (query: string) => ['admin', 'restricted-zones', 'list', query] as const,
  zone: (id: string) => ['admin', 'restricted-zones', 'detail', id] as const,
  safetyRules: () => ['admin', 'safety-rules'] as const,
  safetyFindingCatalog: () => ['admin', 'safety-rules', 'finding-catalog'] as const,
  safetyRuleList: (query: string) => ['admin', 'safety-rules', 'list', query] as const,
  safetyRule: (id: string) => ['admin', 'safety-rules', 'detail', id] as const,
  safetyRulePreview: (id: string, revision: number) =>
    ['admin', 'safety-rules', 'preview', id, revision] as const,
  audits: () => ['admin', 'audit'] as const,
  auditList: (query: string) => ['admin', 'audit', 'list', query] as const,
  audit: (id: string) => ['admin', 'audit', 'detail', id] as const,
  auditOptions: () => ['admin', 'audit', 'options'] as const,
  providerStatus: () => ['admin', 'provider-status'] as const,
  operations: () => ['admin', 'operations'] as const,
  templateModeration: () => ['admin', 'flight-plan-template-moderation'] as const,
  templateModerationList: (query: string) =>
    ['admin', 'flight-plan-template-moderation', 'list', query] as const,
  templateModerationReport: (id: string) =>
    ['admin', 'flight-plan-template-moderation', 'report', id] as const,
};

export function listAdminUsers(request: RequestWithSession, query: string, signal?: AbortSignal) {
  return request<Page<AdminUser>>(
    `/admin/users?${query}`,
    signal === undefined ? undefined : { signal },
  );
}

export function listAuditLogs(request: RequestWithSession, query: string, signal?: AbortSignal) {
  return request<Page<AuditListItem>>(
    `/admin/audit?${query}`,
    signal === undefined ? undefined : { signal },
  );
}

export function getAuditLog(request: RequestWithSession, id: string) {
  return request<AuditDetail>(`/admin/audit/${id}`);
}

export function getAuditOptions(request: RequestWithSession) {
  return request<AuditOptions>('/admin/audit/options');
}

export function getProviderStatus(request: RequestWithSession, refresh = false) {
  return request<ProviderStatusResponse>(
    refresh ? '/admin/provider-status?refresh=true' : '/admin/provider-status',
  );
}

export function getAdminOperations(request: RequestWithSession, refresh = false) {
  return request<AdminOperationsResponse>(
    refresh ? '/admin/operations?refresh=true' : '/admin/operations',
  );
}

export function listAdminTemplateReports(
  request: RequestWithSession,
  query: string,
  signal?: AbortSignal,
): Promise<Page<AdminTemplateReport> & Readonly<{ totalPages: number }>> {
  return request<Page<AdminTemplateReport> & Readonly<{ totalPages: number }>>(
    `/admin/flight-plan-template-moderation/reports?${query}`,
    signal === undefined ? undefined : { signal },
  );
}

export function getAdminTemplateReport(request: RequestWithSession, id: string) {
  return request<AdminTemplateReport>(`/admin/flight-plan-template-moderation/reports/${id}`);
}

export function moderateTemplateContent(
  request: RequestWithSession,
  target: AdminTemplateReport,
  action: 'hide' | 'remove' | 'restore',
  reason: string,
  note?: string,
) {
  const resource = target.targetType === 'TEMPLATE' ? 'templates' : 'reviews';
  return request(
    `/admin/flight-plan-template-moderation/${resource}/${target.targetId}/actions/${action}`,
    {
      body: JSON.stringify({
        expectedUpdatedAt: target.targetUpdatedAt,
        reason,
        ...(note?.trim() ? { note: note.trim() } : {}),
      }),
      headers: JSON_REQUEST_HEADERS,
      method: 'POST',
    },
  );
}

export function dismissTemplateReport(
  request: RequestWithSession,
  reportId: string,
  reason: string,
  note?: string,
) {
  return request(`/admin/flight-plan-template-moderation/reports/${reportId}/actions/dismiss`, {
    body: JSON.stringify({ reason, ...(note?.trim() ? { note: note.trim() } : {}) }),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function getAdminUser(request: RequestWithSession, id: string) {
  return request<AdminUser>(`/admin/users/${id}`);
}

export function changeAdminUserStatus(
  request: RequestWithSession,
  user: AdminUser,
  action: 'archive' | 'lock' | 'unlock',
  reasonCode: 'OTHER' | 'POLICY' | 'REQUESTED' | 'SECURITY',
  note?: string,
) {
  return request<AdminUser>(`/admin/users/${user.id}/actions/${action}`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({
      expectedUpdatedAt: user.updatedAt,
      reasonCode,
      ...(note?.trim() ? { note: note.trim() } : {}),
    }),
  });
}

export function listAdminDroneModels(
  request: RequestWithSession,
  query: string,
  signal?: AbortSignal,
) {
  return request<Page<AdminDroneModel>>(
    `/admin/drone-models?${query}`,
    signal === undefined ? undefined : { signal },
  );
}

export function getAdminDroneModel(request: RequestWithSession, id: string) {
  return request<AdminDroneModel>(`/admin/drone-models/${id}`);
}

export function createAdminDroneModel(request: RequestWithSession, input: DroneModelInput) {
  return request<AdminDroneModel>('/admin/drone-models', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function createAdminDroneModelsBulk(
  request: RequestWithSession,
  items: readonly DroneModelInput[],
) {
  return request<BulkCreateDroneModelsResult>('/admin/drone-models/bulk-drafts', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({ items }),
  });
}

export function updateAdminDroneModel(
  request: RequestWithSession,
  model: AdminDroneModel,
  input: Omit<DroneModelInput, 'manufacturer' | 'modelName' | 'version'>,
) {
  const { cruiseSpeedMps, maxSpeedMps, maxWindSpeedMps, nominalFlightMinutes, weightKg } = input;
  return request<AdminDroneModel>(`/admin/drone-models/${model.id}`, {
    method: 'PATCH',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({
      cruiseSpeedMps,
      expectedUpdatedAt: model.updatedAt,
      maxSpeedMps,
      maxWindSpeedMps,
      nominalFlightMinutes,
      weightKg,
    }),
  });
}

export function changeAdminDroneModel(
  request: RequestWithSession,
  model: AdminDroneModel,
  action: 'archive' | 'publish',
) {
  return request<AdminDroneModel>(`/admin/drone-models/${model.id}/actions/${action}`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({ expectedUpdatedAt: model.updatedAt }),
  });
}

export function createAdminDroneModelVersion(
  request: RequestWithSession,
  model: AdminDroneModel,
  version: number,
) {
  return request<AdminDroneModel>(`/admin/drone-models/${model.id}/actions/create-version`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({ expectedUpdatedAt: model.updatedAt, version }),
  });
}

export function listAdminRestrictedZones(
  request: RequestWithSession,
  query: string,
  signal?: AbortSignal,
) {
  return request<Page<AdminRestrictedZone>>(
    `/admin/restricted-zones?${query}`,
    signal === undefined ? undefined : { signal },
  );
}

export function getAdminRestrictedZone(request: RequestWithSession, id: string) {
  return request<AdminRestrictedZone>(`/admin/restricted-zones/${id}`);
}

export function previewAdminRestrictedZone(
  request: RequestWithSession,
  input: RestrictedZoneInput,
) {
  return request<RestrictedZonePreview>('/admin/restricted-zones/import/preview', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({
      geoJson: {
        type: 'Feature',
        geometry: input.geometry,
        properties: input,
      },
    }),
  }).then((preview) => {
    const first = preview as unknown as RestrictedZoneImportPreview;
    const result = first.results[0];
    if (result === undefined)
      throw new Error('Bản xem trước khu vực hạn chế không trả về kết quả.');
    return { ...result.validation, overlaps: result.overlaps } as RestrictedZonePreview;
  });
}

export function createAdminRestrictedZone(request: RequestWithSession, input: RestrictedZoneInput) {
  return request<AdminRestrictedZone>('/admin/restricted-zones', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function updateAdminRestrictedZone(
  request: RequestWithSession,
  zone: AdminRestrictedZone,
  input: RestrictedZoneInput,
) {
  return request<AdminRestrictedZone>(`/admin/restricted-zones/${zone.id}`, {
    method: 'PATCH',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({
      altitudeCeilingM: input.altitudeCeilingM,
      altitudeFloorM: input.altitudeFloorM,
      description: input.description,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo,
      geometry: input.geometry,
      name: input.name,
      restrictionType: input.restrictionType,
      severity: input.severity,
      sourceReference: input.sourceReference,
      expectedUpdatedAt: zone.updatedAt,
    }),
  });
}

export function changeAdminRestrictedZone(
  request: RequestWithSession,
  zone: AdminRestrictedZone,
  action: 'archive' | 'publish',
) {
  return request<AdminRestrictedZone>(`/admin/restricted-zones/${zone.id}/actions/${action}`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({
      expectedGeometryHash: zone.geometryHash,
      expectedUpdatedAt: zone.updatedAt,
    }),
  });
}

export function createAdminRestrictedZoneVersion(
  request: RequestWithSession,
  zone: AdminRestrictedZone,
  version: number,
) {
  return request<AdminRestrictedZone>(`/admin/restricted-zones/${zone.id}/actions/create-version`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({ expectedUpdatedAt: zone.updatedAt, version }),
  });
}

export function previewRestrictedZoneImport(request: RequestWithSession, geoJson: unknown) {
  return request<RestrictedZoneImportPreview>('/admin/restricted-zones/import/preview', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({ geoJson }),
  });
}

export function commitRestrictedZoneImport(
  request: RequestWithSession,
  geoJson: unknown,
  previewHash: string,
) {
  return request<
    Readonly<{ createdIds: readonly string[]; featureCount: number; previewHash: string }>
  >('/admin/restricted-zones/import', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify({ geoJson, previewHash }),
  });
}

export function listAdminSafetyRules(
  request: RequestWithSession,
  query: string,
  signal?: AbortSignal,
) {
  return request<Page<AdminSafetyRuleSet>>(
    `/admin/safety-rules?${query}`,
    signal === undefined ? undefined : { signal },
  );
}

export function getAdminSafetyFindingCatalog(request: RequestWithSession) {
  return request<AdminSafetyFindingCatalog>('/admin/safety-rules/finding-catalog');
}

export function getAdminSafetyRule(request: RequestWithSession, id: string) {
  return request<AdminSafetyRuleSet>(`/admin/safety-rules/${id}`);
}

export function createAdminSafetyRule(request: RequestWithSession, input: SafetyRuleDraftInput) {
  return request<AdminSafetyRuleSet>('/admin/safety-rules', {
    body: JSON.stringify(input),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function updateAdminSafetyRule(
  request: RequestWithSession,
  current: AdminSafetyRuleSet,
  input: SafetyRuleDraftInput,
) {
  return request<AdminSafetyRuleSet>(`/admin/safety-rules/${current.id}`, {
    body: JSON.stringify({
      confidencePolicyVersion: input.confidencePolicyVersion,
      description: input.description,
      displayName: input.displayName,
      effectiveFrom: input.effectiveFrom,
      effectiveUntil: input.effectiveUntil,
      expectedRevision: current.revision,
      policyConfig: input.policyConfig,
      rules: input.rules,
      schemaVersion: input.schemaVersion,
      scoreFormulaVersion: input.scoreFormulaVersion,
      statusPolicyVersion: input.statusPolicyVersion,
    }),
    headers: JSON_REQUEST_HEADERS,
    method: 'PATCH',
  });
}

export function previewAdminSafetyRule(
  request: RequestWithSession,
  current: AdminSafetyRuleSet,
  input: SafetyRuleDraftInput,
) {
  return request<SafetyRulePreview>(`/admin/safety-rules/${current.id}/actions/preview`, {
    body: JSON.stringify({ ...input, expectedRevision: current.revision }),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function publishAdminSafetyRule(
  request: RequestWithSession,
  current: AdminSafetyRuleSet,
  previewHash: string,
) {
  return request<AdminSafetyRuleSet>(`/admin/safety-rules/${current.id}/actions/publish`, {
    body: JSON.stringify({
      expectedCanonicalHash: previewHash,
      expectedRevision: current.revision,
    }),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function archiveAdminSafetyRule(request: RequestWithSession, current: AdminSafetyRuleSet) {
  return request<AdminSafetyRuleSet>(`/admin/safety-rules/${current.id}/actions/archive`, {
    body: JSON.stringify({ expectedRevision: current.revision }),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

export function createAdminSafetyRuleVersion(
  request: RequestWithSession,
  current: AdminSafetyRuleSet,
  version: string,
) {
  return request<AdminSafetyRuleSet>(`/admin/safety-rules/${current.id}/actions/create-version`, {
    body: JSON.stringify({ expectedRevision: current.revision, version }),
    headers: JSON_REQUEST_HEADERS,
    method: 'POST',
  });
}

const adminErrorMessages: Readonly<Record<string, string>> = {
  AUDIT_LOG_NOT_FOUND: 'Sự kiện kiểm toán này không còn tồn tại.',
  AUDIT_DATE_RANGE_INVALID: 'Chọn khoảng ngày kiểm toán hợp lệ.',
  AUDIT_FILTER_INVALID: 'Một hoặc nhiều bộ lọc kiểm toán không hợp lệ.',
  ADMIN_LAST_ACTIVE_ADMIN_REQUIRED: 'Phải duy trì ít nhất một quản trị viên đang hoạt động.',
  ADMIN_USER_SELF_STATUS_CHANGE_FORBIDDEN: 'Bạn không thể khóa hoặc lưu trữ tài khoản của mình.',
  ADMIN_USER_VERSION_CONFLICT:
    'Người dùng này đã thay đổi kể từ khi tải trang. Hãy làm mới và thử lại.',
  ADMIN_AUDIT_WRITE_FAILED: 'Thay đổi chưa được lưu vì không thể ghi bản ghi kiểm toán.',
  DRONE_MODEL_VERSION_ALREADY_EXISTS: 'Phiên bản mẫu drone này đã tồn tại.',
  DRONE_MODEL_BULK_CONFLICT: 'Không thể tạo danh sách vì một số phiên bản đã tồn tại.',
  DRONE_MODEL_BULK_VALIDATION_FAILED: 'Danh sách có mẫu drone bị trùng hoặc chưa hợp lệ.',
  DRONE_MODEL_VERSION_CONFLICT:
    'Mẫu drone này đã thay đổi kể từ khi tải trang. Hãy làm mới và thử lại.',
  DRONE_MODEL_DRAFT_REQUIRED: 'Chỉ có thể chỉnh sửa phiên bản nháp.',
  DRONE_MODEL_ALREADY_ARCHIVED: 'Phiên bản mẫu drone này đã được lưu trữ.',
  RESTRICTED_ZONE_VERSION_ALREADY_EXISTS: 'Mã và phiên bản khu vực hạn chế này đã tồn tại.',
  RESTRICTED_ZONE_VERSION_CONFLICT:
    'Khu vực hạn chế này đã thay đổi kể từ khi tải trang. Hãy làm mới và thử lại.',
  RESTRICTED_ZONE_DRAFT_REQUIRED: 'Chỉ có thể chỉnh sửa hoặc xuất bản khu vực hạn chế nháp.',
  RESTRICTED_ZONE_GEOMETRY_INVALID:
    'Hình học không hợp lệ. Hãy xem các lỗi được chỉ ra trên bản đồ.',
  RESTRICTED_ZONE_GEOMETRY_TOO_COMPLEX: 'Hình học vượt quá giới hạn được hỗ trợ.',
  RESTRICTED_ZONE_IMPORT_CONFLICT:
    'Tệp đã thay đổi sau khi xem trước. Hãy xem trước lại trước khi nhập.',
  RESTRICTED_ZONE_IMPORT_INVALID: 'Tệp GeoJSON có lỗi cần sửa trước khi nhập.',
  SAFETY_RULE_SET_NOT_FOUND: 'Bộ quy tắc an toàn này không còn tồn tại.',
  SAFETY_RULE_DRAFT_REQUIRED: 'Chỉ có thể chỉnh sửa bộ quy tắc an toàn nháp.',
  SAFETY_RULE_PUBLISHED_IMMUTABLE:
    'Quy tắc an toàn đã xuất bản không thể chỉnh sửa. Hãy tạo phiên bản mới để thay đổi.',
  SAFETY_RULE_STATUS_TRANSITION_INVALID: 'Thao tác vòng đời này không còn khả dụng.',
  SAFETY_RULE_VERSION_ALREADY_EXISTS: 'Phiên bản quy tắc an toàn này đã tồn tại.',
  SAFETY_RULE_VERSION_CONFLICT:
    'Bản nháp quy tắc an toàn đã thay đổi kể từ khi tải trang. Hãy làm mới và thử lại.',
  SAFETY_RULE_VALIDATION_FAILED: 'Hãy sửa các lỗi trong quy tắc an toàn rồi thử lại.',
  SAFETY_RULE_PREVIEW_STALE:
    'Bản nháp đã thay đổi sau khi xem trước. Hãy xem trước lại trước khi xuất bản.',
  SAFETY_RULE_EFFECTIVE_WINDOW_INVALID: 'Khoảng thời gian hiệu lực không hợp lệ.',
  SAFETY_RULE_EFFECTIVE_WINDOW_CONFLICT:
    'Khoảng thời gian hiệu lực này xung đột với phiên bản quy tắc an toàn đã xuất bản.',
};

export function getAdminErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return (
      adminErrorMessages[error.options.code] ??
      (error.options.status >= 500
        ? 'SkyRoute không thể hoàn tất yêu cầu này. Hãy thử lại.'
        : 'Không thể hoàn tất thay đổi được yêu cầu.')
    );
  }
  return 'Không thể kết nối với SkyRoute. Hãy kiểm tra kết nối và thử lại.';
}

export type AdminFieldErrorContext =
  | 'drone-model'
  | 'drone-model-version'
  | 'restricted-zone'
  | 'restricted-zone-version'
  | 'safety-rule-version';

export function getAdminFieldError(
  error: unknown,
  context: AdminFieldErrorContext,
): Readonly<{ field: 'version'; message: string }> | null {
  if (!(error instanceof ApiClientError)) return null;

  if (
    (context === 'drone-model' || context === 'drone-model-version') &&
    error.options.code === 'DRONE_MODEL_VERSION_ALREADY_EXISTS'
  ) {
    return { field: 'version', message: 'Phiên bản mẫu drone này đã tồn tại.' };
  }
  if (
    (context === 'restricted-zone' || context === 'restricted-zone-version') &&
    error.options.code === 'RESTRICTED_ZONE_VERSION_ALREADY_EXISTS'
  ) {
    return { field: 'version', message: 'Mã và phiên bản khu vực này đã tồn tại.' };
  }
  if (
    context === 'safety-rule-version' &&
    error.options.code === 'SAFETY_RULE_VERSION_ALREADY_EXISTS'
  ) {
    return { field: 'version', message: 'Phiên bản quy tắc an toàn này đã tồn tại.' };
  }

  return null;
}

export function getAdminErrorDetails(error: unknown): readonly string[] {
  return error instanceof ApiClientError ? (error.options.details ?? []) : [];
}
