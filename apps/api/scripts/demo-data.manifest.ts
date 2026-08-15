import {
  FlightPlanTemplateCategory,
  FlightPlanTemplatePoiType,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { WaypointType } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { UserRole } from '../src/modules/users/entities/user.enums';

export const DEMO_EMAIL_SUFFIX = '.demo@skyroute.local';
export const DEMO_SESSION_ID = 'demo-seed-session';

export type DemoUserKey = 'admin' | 'creator' | 'consumer' | 'experienced' | 'newcomer';
export type DemoDroneKey =
  | 'creator-scout'
  | 'creator-trainer'
  | 'consumer-surveyor'
  | 'experienced-scout'
  | 'newcomer-trainer';
export type DemoBatteryKey =
  | 'creator-scout-main'
  | 'creator-scout-spare'
  | 'creator-trainer-main'
  | 'consumer-surveyor-main'
  | 'consumer-surveyor-spare'
  | 'experienced-scout-main'
  | 'experienced-scout-spare'
  | 'newcomer-trainer-main';
export type DemoPlanKey =
  | 'vung-tau-sunrise'
  | 'vung-tau-lighthouse'
  | 'ho-tram-sunset'
  | 'long-hai-coast'
  | 'da-lat-tea-hill'
  | 'da-nang-my-khe'
  | 'hoan-kiem-reference'
  | 'short-practice'
  | 'consumer-vung-tau'
  | 'consumer-ho-tram'
  | 'experienced-long-hai'
  | 'newcomer-practice';
export type DemoTemplateKey =
  | 'vung-tau-lighthouse'
  | 'ho-tram-sunset'
  | 'long-hai-coast'
  | 'da-lat-tea-hill'
  | 'practice-draft';

export type DemoWaypoint = Readonly<{
  altitudeMeters: number;
  hoverSeconds: number;
  latitude: number;
  longitude: number;
  order: number;
  poi?: Readonly<{
    description: string;
    title: string;
    type: FlightPlanTemplatePoiType;
  }>;
  speedMps: number;
  type: WaypointType;
}>;

export type DemoPlan = Readonly<{
  batteryKey: DemoBatteryKey;
  droneKey: DemoDroneKey;
  key: DemoPlanKey;
  name: string;
  ownerKey: DemoUserKey;
  reservePercent: number;
  scheduledAt: string;
  waypoints: readonly DemoWaypoint[];
}>;

const waypoint = (
  order: number,
  latitude: number,
  longitude: number,
  altitudeMeters: number,
  speedMps: number,
  hoverSeconds = 0,
  poi?: DemoWaypoint['poi'],
): DemoWaypoint => ({
  altitudeMeters,
  hoverSeconds,
  latitude,
  longitude,
  order,
  ...(poi === undefined ? {} : { poi }),
  speedMps,
  type: order === 0 ? WaypointType.HOME : WaypointType.WAYPOINT,
});

const routes = {
  vungTauSunrise: [
    waypoint(0, 10.3347, 107.0917, 25, 8),
    waypoint(1, 10.336, 107.094, 45, 9, 12, {
      description: 'Điểm quan sát đường bờ biển vào đầu hành trình.',
      title: 'Toàn cảnh Bãi Sau',
      type: FlightPlanTemplatePoiType.SCENIC,
    }),
    waypoint(2, 10.3382, 107.0928, 52, 9, 8, {
      description: 'Dừng ngắn để ghi hình hướng về phía biển.',
      title: 'Điểm quay ven biển',
      type: FlightPlanTemplatePoiType.VIDEO,
    }),
    waypoint(3, 10.3364, 107.0899, 38, 8),
  ],
  vungTauLighthouse: [
    waypoint(0, 10.3279, 107.0807, 32, 8),
    waypoint(1, 10.3292, 107.082, 58, 8, 10),
    waypoint(2, 10.3304, 107.0833, 72, 8, 15, {
      description: 'Điểm chụp tham khảo ở sườn núi, không phải chỉ dẫn bay.',
      title: 'Góc nhìn sườn Núi Nhỏ',
      type: FlightPlanTemplatePoiType.PHOTO,
    }),
    waypoint(3, 10.3295, 107.0852, 60, 8),
    waypoint(4, 10.3276, 107.0838, 42, 8),
  ],
  hoTramSunset: [
    waypoint(0, 10.4716, 107.421, 24, 9),
    waypoint(1, 10.4727, 107.4238, 42, 10, 8),
    waypoint(2, 10.4741, 107.4268, 48, 10, 12, {
      description: 'Điểm ghi hình đường bờ biển trong điều kiện phù hợp.',
      title: 'Dải bờ biển Hồ Tràm',
      type: FlightPlanTemplatePoiType.VIDEO,
    }),
    waypoint(3, 10.4722, 107.4282, 40, 9),
    waypoint(4, 10.4704, 107.4252, 35, 9),
  ],
  longHaiCoast: [
    waypoint(0, 10.3867, 107.231, 22, 9),
    waypoint(1, 10.3885, 107.2332, 38, 10, 5),
    waypoint(2, 10.3901, 107.2355, 44, 10, 10),
    waypoint(3, 10.389, 107.238, 46, 10, 10, {
      description: 'Điểm chuyển hướng dọc tuyến ven biển.',
      title: 'Khúc cua Long Hải',
      type: FlightPlanTemplatePoiType.SCENIC,
    }),
    waypoint(4, 10.3869, 107.2366, 34, 9),
  ],
  daLatTeaHill: [
    waypoint(0, 11.8868, 108.5657, 35, 8),
    waypoint(1, 11.8881, 108.5674, 52, 8, 8),
    waypoint(2, 11.8896, 108.5688, 65, 8, 12, {
      description: 'Điểm chụp cảnh quan nông nghiệp từ khoảng cách ngắn.',
      title: 'Đồi chè Cầu Đất',
      type: FlightPlanTemplatePoiType.PHOTO,
    }),
    waypoint(3, 11.8887, 108.571, 58, 8),
  ],
  daNangMyKhe: [
    waypoint(0, 16.0545, 108.2464, 24, 9),
    waypoint(1, 16.056, 108.2484, 38, 10, 8),
    waypoint(2, 16.0575, 108.2505, 42, 10, 8),
    waypoint(3, 16.0557, 108.252, 36, 9),
  ],
  hoanKiemReference: [
    waypoint(0, 21.0287, 105.8522, 20, 7),
    waypoint(1, 21.0295, 105.8532, 28, 7, 5),
    waypoint(2, 21.0284, 105.8541, 30, 7, 5),
  ],
  shortPractice: [
    waypoint(0, 10.7621, 106.6578, 15, 6),
    waypoint(1, 10.7627, 106.6584, 22, 6, 5),
    waypoint(2, 10.7631, 106.6577, 20, 6),
  ],
} as const satisfies Readonly<Record<string, readonly DemoWaypoint[]>>;

export const demoUsers = [
  {
    key: 'admin',
    email: `admin${DEMO_EMAIL_SUFFIX}`,
    displayName: 'Quản trị Demo SkyRoute',
    role: UserRole.ADMIN,
  },
  {
    key: 'creator',
    email: `minh.anh${DEMO_EMAIL_SUFFIX}`,
    displayName: 'Nguyễn Minh Anh',
    role: UserRole.USER,
  },
  {
    key: 'consumer',
    email: `quang.huy${DEMO_EMAIL_SUFFIX}`,
    displayName: 'Trần Quang Huy',
    role: UserRole.USER,
  },
  {
    key: 'experienced',
    email: `thao.nguyen${DEMO_EMAIL_SUFFIX}`,
    displayName: 'Nguyễn Thu Thảo',
    role: UserRole.USER,
  },
  {
    key: 'newcomer',
    email: `duc.tran${DEMO_EMAIL_SUFFIX}`,
    displayName: 'Trần Minh Đức',
    role: UserRole.USER,
  },
] as const satisfies readonly Readonly<{
  displayName: string;
  email: string;
  key: DemoUserKey;
  role: UserRole;
}>[];

export const demoDrones = [
  {
    key: 'creator-scout',
    ownerKey: 'creator',
    modelName: 'Scout',
    displayName: 'Scout — Máy chính',
  },
  {
    key: 'creator-trainer',
    ownerKey: 'creator',
    modelName: 'Trainer',
    displayName: 'Trainer — Luyện tập',
  },
  {
    key: 'consumer-surveyor',
    ownerKey: 'consumer',
    modelName: 'Surveyor',
    displayName: 'Surveyor — Quay ngoại cảnh',
  },
  {
    key: 'experienced-scout',
    ownerKey: 'experienced',
    modelName: 'Scout',
    displayName: 'Scout — Hành trình ven biển',
  },
  {
    key: 'newcomer-trainer',
    ownerKey: 'newcomer',
    modelName: 'Trainer',
    displayName: 'Trainer — Chuyến bay đầu tiên',
  },
] as const satisfies readonly Readonly<{
  displayName: string;
  key: DemoDroneKey;
  modelName: string;
  ownerKey: DemoUserKey;
}>[];

export const demoBatteries = [
  {
    key: 'creator-scout-main',
    droneKey: 'creator-scout',
    name: 'Pin chính — 94% sức khỏe',
    capacity: 5200,
    healthPercent: 94,
    cycleCount: 48,
  },
  {
    key: 'creator-scout-spare',
    droneKey: 'creator-scout',
    name: 'Pin dự phòng — 89% sức khỏe',
    capacity: 5200,
    healthPercent: 89,
    cycleCount: 86,
  },
  {
    key: 'creator-trainer-main',
    droneKey: 'creator-trainer',
    name: 'Pin luyện tập — 97% sức khỏe',
    capacity: 3600,
    healthPercent: 97,
    cycleCount: 24,
  },
  {
    key: 'consumer-surveyor-main',
    droneKey: 'consumer-surveyor',
    name: 'Pin chính — 92% sức khỏe',
    capacity: 6800,
    healthPercent: 92,
    cycleCount: 61,
  },
  {
    key: 'consumer-surveyor-spare',
    droneKey: 'consumer-surveyor',
    name: 'Pin dự phòng — 82% sức khỏe',
    capacity: 6800,
    healthPercent: 82,
    cycleCount: 133,
  },
  {
    key: 'experienced-scout-main',
    droneKey: 'experienced-scout',
    name: 'Pin A — 100% sức khỏe',
    capacity: 5200,
    healthPercent: 100,
    cycleCount: 8,
  },
  {
    key: 'experienced-scout-spare',
    droneKey: 'experienced-scout',
    name: 'Pin B — 90% sức khỏe',
    capacity: 5200,
    healthPercent: 90,
    cycleCount: 72,
  },
  {
    key: 'newcomer-trainer-main',
    droneKey: 'newcomer-trainer',
    name: 'Pin đầu tiên — 98% sức khỏe',
    capacity: 3600,
    healthPercent: 98,
    cycleCount: 12,
  },
] as const satisfies readonly Readonly<{
  capacity: number;
  cycleCount: number;
  droneKey: DemoDroneKey;
  healthPercent: number;
  key: DemoBatteryKey;
  name: string;
}>[];

export const demoPlans: readonly DemoPlan[] = [
  {
    key: 'vung-tau-sunrise',
    ownerKey: 'creator',
    droneKey: 'creator-scout',
    batteryKey: 'creator-scout-main',
    name: 'Bình minh Bãi Sau — Vũng Tàu',
    reservePercent: 22,
    scheduledAt: '2026-09-12T22:30:00.000Z',
    waypoints: routes.vungTauSunrise,
  },
  {
    key: 'vung-tau-lighthouse',
    ownerKey: 'creator',
    droneKey: 'creator-scout',
    batteryKey: 'creator-scout-spare',
    name: 'Hải đăng Vũng Tàu — vòng ngắm cảnh',
    reservePercent: 25,
    scheduledAt: '2026-09-18T08:00:00.000Z',
    waypoints: routes.vungTauLighthouse,
  },
  {
    key: 'ho-tram-sunset',
    ownerKey: 'creator',
    droneKey: 'creator-scout',
    batteryKey: 'creator-scout-main',
    name: 'Hồ Tràm — quay hoàng hôn',
    reservePercent: 24,
    scheduledAt: '2026-10-03T09:30:00.000Z',
    waypoints: routes.hoTramSunset,
  },
  {
    key: 'long-hai-coast',
    ownerKey: 'consumer',
    droneKey: 'consumer-surveyor',
    batteryKey: 'consumer-surveyor-main',
    name: 'Long Hải — tuyến ven biển',
    reservePercent: 28,
    scheduledAt: '2026-09-27T07:15:00.000Z',
    waypoints: routes.longHaiCoast,
  },
  {
    key: 'da-lat-tea-hill',
    ownerKey: 'experienced',
    droneKey: 'experienced-scout',
    batteryKey: 'experienced-scout-main',
    name: 'Đồi chè Cầu Đất — Đà Lạt',
    reservePercent: 30,
    scheduledAt: '2026-11-08T23:00:00.000Z',
    waypoints: routes.daLatTeaHill,
  },
  {
    key: 'da-nang-my-khe',
    ownerKey: 'experienced',
    droneKey: 'experienced-scout',
    batteryKey: 'experienced-scout-spare',
    name: 'Bãi biển Mỹ Khê — tuyến sáng sớm',
    reservePercent: 25,
    scheduledAt: '2026-10-20T22:45:00.000Z',
    waypoints: routes.daNangMyKhe,
  },
  {
    key: 'hoan-kiem-reference',
    ownerKey: 'experienced',
    droneKey: 'experienced-scout',
    batteryKey: 'experienced-scout-main',
    name: 'Hồ Hoàn Kiếm — tuyến tham khảo',
    reservePercent: 35,
    scheduledAt: '2026-12-02T00:30:00.000Z',
    waypoints: routes.hoanKiemReference,
  },
  {
    key: 'short-practice',
    ownerKey: 'creator',
    droneKey: 'creator-trainer',
    batteryKey: 'creator-trainer-main',
    name: 'Buổi luyện tập ngắn — công viên',
    reservePercent: 20,
    scheduledAt: '2026-08-20T23:30:00.000Z',
    waypoints: routes.shortPractice,
  },
  {
    key: 'consumer-vung-tau',
    ownerKey: 'consumer',
    droneKey: 'consumer-surveyor',
    batteryKey: 'consumer-surveyor-main',
    name: 'Vũng Tàu — hành trình của Quang Huy',
    reservePercent: 27,
    scheduledAt: '2026-10-11T22:20:00.000Z',
    waypoints: routes.vungTauLighthouse,
  },
  {
    key: 'consumer-ho-tram',
    ownerKey: 'consumer',
    droneKey: 'consumer-surveyor',
    batteryKey: 'consumer-surveyor-spare',
    name: 'Hồ Tràm — bản điều chỉnh của Quang Huy',
    reservePercent: 30,
    scheduledAt: '2026-10-24T09:15:00.000Z',
    waypoints: routes.hoTramSunset,
  },
  {
    key: 'experienced-long-hai',
    ownerKey: 'experienced',
    droneKey: 'experienced-scout',
    batteryKey: 'experienced-scout-spare',
    name: 'Long Hải — hành trình của Thu Thảo',
    reservePercent: 26,
    scheduledAt: '2026-11-15T07:00:00.000Z',
    waypoints: routes.longHaiCoast,
  },
  {
    key: 'newcomer-practice',
    ownerKey: 'newcomer',
    droneKey: 'newcomer-trainer',
    batteryKey: 'newcomer-trainer-main',
    name: 'Chuyến bay luyện tập đầu tiên',
    reservePercent: 30,
    scheduledAt: '2026-09-06T01:00:00.000Z',
    waypoints: routes.shortPractice,
  },
];

export const demoTemplates = [
  {
    key: 'vung-tau-lighthouse',
    authorKey: 'creator',
    sourcePlanKey: 'vung-tau-lighthouse',
    name: 'Hải đăng Vũng Tàu — vòng ngắm cảnh',
    description:
      'Lộ trình ngắn quanh khu vực Núi Nhỏ, dành để tham khảo và điều chỉnh theo điều kiện thực tế.',
    category: FlightPlanTemplateCategory.SCENIC,
    locationLabel: 'Vũng Tàu, Bà Rịa - Vũng Tàu',
    locality: 'Vũng Tàu',
    region: 'Bà Rịa - Vũng Tàu',
    status: FlightPlanTemplateStatus.PUBLISHED,
  },
  {
    key: 'ho-tram-sunset',
    authorKey: 'creator',
    sourcePlanKey: 'ho-tram-sunset',
    name: 'Hồ Tràm — tuyến quay hoàng hôn',
    description:
      'Tuyến ven biển nhiều điểm chuyển hướng, cần kiểm tra lại thời tiết và khu vực hạn chế trước mỗi lần dùng.',
    category: FlightPlanTemplateCategory.COASTAL,
    locationLabel: 'Hồ Tràm, Bà Rịa - Vũng Tàu',
    locality: 'Hồ Tràm',
    region: 'Bà Rịa - Vũng Tàu',
    status: FlightPlanTemplateStatus.PUBLISHED,
  },
  {
    key: 'long-hai-coast',
    authorKey: 'consumer',
    sourcePlanKey: 'long-hai-coast',
    name: 'Long Hải — tuyến ngắn ven biển',
    description: 'Lộ trình tham khảo dọc bờ biển với các điểm dừng ngắn để quan sát hướng bay.',
    category: FlightPlanTemplateCategory.COASTAL,
    locationLabel: 'Long Hải, Bà Rịa - Vũng Tàu',
    locality: 'Long Hải',
    region: 'Bà Rịa - Vũng Tàu',
    status: FlightPlanTemplateStatus.PUBLISHED,
  },
  {
    key: 'da-lat-tea-hill',
    authorKey: 'experienced',
    sourcePlanKey: 'da-lat-tea-hill',
    name: 'Đà Lạt — tuyến đồi chè Cầu Đất',
    description:
      'Tuyến cảnh quan ngắn tại khu vực đồi chè; độ cao và thời tiết phải được đánh giá lại theo chuyến bay.',
    category: FlightPlanTemplateCategory.MOUNTAIN,
    locationLabel: 'Cầu Đất, Đà Lạt',
    locality: 'Đà Lạt',
    region: 'Lâm Đồng',
    status: FlightPlanTemplateStatus.PUBLISHED,
  },
  {
    key: 'practice-draft',
    authorKey: 'creator',
    sourcePlanKey: 'short-practice',
    name: 'Bản nháp — vòng luyện tập ngắn',
    description: 'Bản nháp cá nhân để tiếp tục điều chỉnh waypoint.',
    category: FlightPlanTemplateCategory.OTHER,
    locationLabel: 'Thành phố Hồ Chí Minh',
    locality: 'Thành phố Hồ Chí Minh',
    region: 'Thành phố Hồ Chí Minh',
    status: FlightPlanTemplateStatus.DRAFT,
  },
] as const satisfies readonly Readonly<{
  authorKey: DemoUserKey;
  category: FlightPlanTemplateCategory;
  description: string;
  key: DemoTemplateKey;
  locality: string;
  locationLabel: string;
  name: string;
  region: string;
  sourcePlanKey: DemoPlanKey;
  status: FlightPlanTemplateStatus;
}>[];

export const demoTemplateUses = [
  { consumerPlanKey: 'consumer-vung-tau', templateKey: 'vung-tau-lighthouse' },
  { consumerPlanKey: 'consumer-ho-tram', templateKey: 'ho-tram-sunset' },
  { consumerPlanKey: 'experienced-long-hai', templateKey: 'long-hai-coast' },
] as const satisfies readonly Readonly<{
  consumerPlanKey: DemoPlanKey;
  templateKey: DemoTemplateKey;
}>[];

export const demoTemplateSaves = [
  { userKey: 'consumer', templateKey: 'vung-tau-lighthouse' },
  { userKey: 'consumer', templateKey: 'da-lat-tea-hill' },
  { userKey: 'experienced', templateKey: 'vung-tau-lighthouse' },
  { userKey: 'newcomer', templateKey: 'ho-tram-sunset' },
  { userKey: 'creator', templateKey: 'long-hai-coast' },
] as const satisfies readonly Readonly<{ templateKey: DemoTemplateKey; userKey: DemoUserKey }>[];

export const demoManualLogs = [
  {
    ownerKey: 'creator',
    planKey: 'short-practice',
    title: 'Nhật ký buổi luyện tập ngắn',
    startedAt: '2026-08-10T23:30:00.000Z',
    durationSeconds: 410,
    distanceMeters: 620,
    batteryStartPercent: 96,
    batteryEndPercent: 78,
    notes: 'Điều kiện ổn định, dữ liệu đang chờ liên kết với một lần phân tích để xác nhận.',
  },
  {
    ownerKey: 'consumer',
    planKey: 'long-hai-coast',
    title: 'Nhật ký khảo sát tuyến Long Hải',
    startedAt: '2026-08-05T07:15:00.000Z',
    durationSeconds: 690,
    distanceMeters: 1280,
    batteryStartPercent: 93,
    batteryEndPercent: 67,
    notes: 'Gió thay đổi nhẹ ở đoạn cuối; đây là bản ghi thủ công chưa xác nhận.',
  },
  {
    ownerKey: 'experienced',
    planKey: 'da-nang-my-khe',
    title: 'Nhật ký tuyến Mỹ Khê sáng sớm',
    startedAt: '2026-07-22T22:45:00.000Z',
    durationSeconds: 575,
    distanceMeters: 1040,
    batteryStartPercent: 98,
    batteryEndPercent: 73,
    notes: 'Hoàn thành tuyến theo kế hoạch; cần chọn Analysis phù hợp trước khi xác nhận.',
  },
] as const satisfies readonly Readonly<{
  batteryEndPercent: number;
  batteryStartPercent: number;
  distanceMeters: number;
  durationSeconds: number;
  notes: string;
  ownerKey: DemoUserKey;
  planKey: DemoPlanKey;
  startedAt: string;
  title: string;
}>[];

export function validateDemoManifest(): void {
  const unique = (values: readonly string[], label: string): void => {
    if (new Set(values).size !== values.length) throw new Error(`Duplicate demo ${label}`);
  };
  unique(
    demoUsers.map((item) => item.email),
    'user email',
  );
  unique(
    demoDrones.map((item) => item.key),
    'drone key',
  );
  unique(
    demoBatteries.map((item) => item.key),
    'battery key',
  );
  unique(
    demoPlans.map((item) => item.key),
    'plan key',
  );
  unique(
    demoTemplates.map((item) => item.key),
    'template key',
  );

  for (const plan of demoPlans) {
    if (plan.waypoints.length < 2) throw new Error(`Incomplete demo route: ${plan.key}`);
    for (const [index, point] of plan.waypoints.entries()) {
      if (point.order !== index) throw new Error(`Non-contiguous demo route: ${plan.key}`);
      if (point.type !== (index === 0 ? WaypointType.HOME : WaypointType.WAYPOINT)) {
        throw new Error(`Invalid demo waypoint type: ${plan.key}`);
      }
      if (
        point.latitude < -90 ||
        point.latitude > 90 ||
        point.longitude < -180 ||
        point.longitude > 180
      ) {
        throw new Error(`Invalid demo coordinate: ${plan.key}`);
      }
    }
    const drone = demoDrones.find((item) => item.key === plan.droneKey);
    const battery = demoBatteries.find((item) => item.key === plan.batteryKey);
    if (drone?.ownerKey !== plan.ownerKey || battery?.droneKey !== plan.droneKey) {
      throw new Error(`Cross-owner demo equipment: ${plan.key}`);
    }
  }

  for (const usage of demoTemplateUses) {
    const template = demoTemplates.find((item) => item.key === usage.templateKey);
    const plan = demoPlans.find((item) => item.key === usage.consumerPlanKey);
    if (template === undefined || plan === undefined || template.authorKey === plan.ownerKey) {
      throw new Error(`Invalid cross-user demo template use: ${usage.templateKey}`);
    }
  }
}
