# SKYROUTE IMPLEMENTATION PLAN

> Kế hoạch kỹ thuật được dẫn xuất từ `spec.md` phiên bản 1.0. Các mục 1-14 áp dụng cho MVP; mục 15 mở phạm vi Giai đoạn 2 đã được phê duyệt riêng cho Flight Plan Template Core.

## 1. Phạm vi kế hoạch

Kế hoạch này bao phủ:

- nền tảng tài khoản, RBAC và dashboard;
- drone, model drone và battery profile;
- Flight Plan và map-first waypoint editor;
- analysis pipeline cho distance/time, battery, restricted zone, weather và terrain giới hạn;
- rule-based Safety Score và Risk Report;
- Flight Log nhập tay/CSV, predicted vs actual;
- Admin, audit, test, observability và deployment.

Ngoài Flight Plan Template Core tại mục 15, kế hoạch hiện tại không chứa hạng mục Giai đoạn 2, sau MVP hoặc nghiên cứu. Terrain chỉ được triển khai ở mức MVP giới hạn được mô tả trong `spec.md` mục 4.8.

## 2. Kiến trúc tổng thể

```text
Browser / Next.js
    |
    | HTTPS REST + SSE
    v
NestJS API
    |-- Auth & RBAC
    |-- Drone/Battery
    |-- Flight Plan/Waypoint
    |-- Analysis Orchestrator
    |-- Safety Rule Engine
    |-- Flight Log
    |-- Admin/Audit
    |
    +--> MySQL 8 + InnoDB + Spatial
    +--> Redis + BullMQ
    +--> S3-compatible Storage
    +--> Weather/Elevation/Map providers
```

### 2.1 Frontend

- Next.js App Router, TypeScript strict.
- Feature-oriented structure.
- shadcn/ui làm component foundation; Tailwind cho layout/tokens.
- MapLibre GL được lazy-load ở màn Flight Planner.
- TanStack Query quản lý server state; form state dùng React Hook Form.
- Zod dùng cho client validation và chia sẻ schema khi phù hợp.
- SSE hiển thị tiến độ analysis; fallback polling nếu kết nối bị ngắt.

### 2.2 Backend

NestJS module đề xuất:

```text
src/modules/
  auth/
  users/
  drone-models/
  drones/
  batteries/
  flight-plans/
  waypoints/
  analyses/
  weather/
  restricted-zones/
  terrain/
  safety-rules/
  flight-logs/
  admin/
  audit/
  health/
```

Mỗi module gồm controller, service/use-case, repository adapter, DTO, policy/guard và test.

### 2.3 Data và background processing

- MySQL 8 với InnoDB lưu dữ liệu nghiệp vụ; TypeORM kết nối qua driver `mysql2`.
- MySQL 8 Spatial lưu Point/LineString/MultiPolygon theo SRID 4326 và xử lý intersection/distance.
- Redis dùng cache weather/elevation, rate limit và job state.
- BullMQ chạy analysis pipeline và import CSV.
- Object storage lưu file log gốc; metadata và trạng thái xử lý lưu trong DB.

## 3. Mô hình dữ liệu đề xuất

### 3.1 Identity

- `User`: id `BIGINT UNSIGNED AUTO_INCREMENT`, email `VARCHAR(320)`, passwordHash `VARCHAR(255)`, displayName `VARCHAR(120)`, role/status `ENUM`, lastLoginAt `DATETIME(3)` nullable.
- `RefreshTokenSession`: id/userId `BIGINT UNSIGNED`, tokenHash `VARCHAR(255)`, expiresAt/revokedAt `DATETIME(3)`, deviceMetadata `JSON`.
- Unique: `User.email`, `RefreshTokenSession.tokenHash`; index session theo `userId`, `expiresAt`.

### 3.2 Drone domain

- `DroneModel`: id `BIGINT UNSIGNED AUTO_INCREMENT`, manufacturer/modelName `VARCHAR(120)`, weight/cruiseSpeed/maxSpeed/maxWindSpeed `DECIMAL(10,3)`, nominalFlightMinutes `DECIMAL(10,2)`, version `INT UNSIGNED`, status `ENUM`.
- `UserDrone`: id/ownerId/droneModelId `BIGINT UNSIGNED`, customSpecs `JSON`, displayName `VARCHAR(120)`, archivedAt `DATETIME(3)` nullable.
- `Battery`: id/userDroneId `BIGINT UNSIGNED`, name/alias `VARCHAR(120)`, capacity `DECIMAL(12,3)`, healthPercent `DECIMAL(5,2)`, cycleCount `INT UNSIGNED` nullable, archivedAt `DATETIME(3)` nullable.
- Unique: `(manufacturer, modelName, version)`; index theo `UserDrone.ownerId`, `Battery.userDroneId` và `archivedAt`.

### 3.3 Flight planning

- `FlightPlan`: id/ownerId/userDroneId/batteryId/latestAnalysisId `BIGINT UNSIGNED`, name `VARCHAR(160)`, status `ENUM`, scheduledAt/archivedAt `DATETIME(3)`, reservePercent `DECIMAL(5,2)`, routeVersion `INT UNSIGNED`.
- `Waypoint`: id/flightPlanId `BIGINT UNSIGNED`, order `INT UNSIGNED`, geometry `POINT NOT NULL SRID 4326`, altitudeMeters/speedMps `DECIMAL(10,3)`, hoverSeconds `DECIMAL(10,2)`, type `ENUM('HOME','WAYPOINT')`.
- Unique: `(flightPlanId, order)`; index plan theo `(ownerId, status)`, `scheduledAt`. Waypoint được đọc theo plan/order nên chưa cần spatial index trong MVP.

### 3.4 External data và risk

- `RestrictedZone`: id `BIGINT UNSIGNED AUTO_INCREMENT`, geometry `MULTIPOLYGON NOT NULL SRID 4326`, zoneType/severity/status `ENUM`, validFrom/validTo/fetchedAt `DATETIME(3)`, sourceName `VARCHAR(160)`, sourceReference `VARCHAR(2048)`, version `INT UNSIGNED`. Polygon input được chuẩn hóa thành MultiPolygon.
- `WeatherSnapshot`: id `BIGINT UNSIGNED AUTO_INCREMENT`, coordinate `POINT NOT NULL SRID 4326`, provider `VARCHAR(80)`, forecastAt/fetchedAt/expiresAt `DATETIME(3)`, normalizedPayload `JSON`, rawPayloadReference `VARCHAR(2048)` nullable.
- `TerrainSample`: id `BIGINT UNSIGNED AUTO_INCREMENT`, coordinate `POINT NOT NULL SRID 4326`, provider `VARCHAR(80)`, elevationMeters `DECIMAL(10,3)`, fetchedAt `DATETIME(3)`, resolution/confidence metadata `JSON`.
- `SafetyRuleVersion`: id `BIGINT UNSIGNED AUTO_INCREMENT`, version `INT UNSIGNED`, status `ENUM('DRAFT','PUBLISHED','ARCHIVED')`, rules `JSON` hoặc bảng quan hệ chuẩn hóa, publishedAt `DATETIME(3)` nullable.
- Spatial index bắt buộc cho `RestrictedZone.geometry`; index zone theo `(status, validFrom, validTo)`; unique cho safety rule version. Weather/Terrain Point dùng cache key theo vị trí-thời gian nên chưa cần spatial index trong MVP.

### 3.5 Analysis

- `FlightAnalysis`: id/planId/safetyRuleVersionId `BIGINT UNSIGNED`, routeVersion/ruleVersion `INT UNSIGNED`, inputHash/idempotencyKey `CHAR(64)`, status/safetyStatus/confidence `ENUM`, score `DECIMAL(5,2)`, startedAt/completedAt `DATETIME(3)`, providerMetadata `JSON`.
- `AnalysisSegment`: id/analysisId/fromWaypointId/toWaypointId `BIGINT UNSIGNED`, distanceMeters/travelSeconds `DECIMAL(14,3)`, battery range `DECIMAL(5,2)`, weather/terrain summary `JSON`.
- `RiskFinding`: id/analysisId/waypointId `BIGINT UNSIGNED`, code `VARCHAR(100)`, category `VARCHAR(50)`, severity `ENUM`, blocker `BOOLEAN`, message/recommendation `TEXT`, segmentIndex `INT UNSIGNED`, sourceMetadata `JSON`.
- Index analysis theo `(planId, routeVersion, inputHash)`; `idempotencyKey` unique cho một lần enqueue; index finding theo `analysisId`, `severity`, `blocker`.

Analysis đã hoàn thành là immutable; chạy lại tạo record mới.

### 3.6 Flight log và audit

- `FlightLog`: id/ownerId/planId `BIGINT UNSIGNED`, sourceType/qualityStatus `ENUM`, fileUrl `VARCHAR(2048)`, importedAt/archivedAt `DATETIME(3)`, validationSummary `JSON`.
- `FlightLogPoint` chỉ thêm nếu MVP cần dữ liệu GPS theo thời gian; nếu không, lưu normalized summary trước.
- `PredictionMetric`: id/logId `BIGINT UNSIGNED`, metricType `ENUM`, predictedValue/actualValue/absoluteError `DECIMAL(14,3)`, percentageError `DECIMAL(8,3)`.
- `AuditLog`: id/actorId/entityId `BIGINT UNSIGNED`, action/entityType `VARCHAR(100)`, requestId `VARCHAR(64)`, beforeJson/afterJson `JSON`, createdAt `DATETIME(3)`; bảng append-only.

### 3.7 Quy ước MySQL 8

- Tất cả table dùng InnoDB, charset `utf8mb4` và collation thống nhất theo môi trường.
- Primary key dùng nhất quán `BIGINT UNSIGNED AUTO_INCREMENT`; mọi foreign key tương ứng dùng `BIGINT UNSIGNED`. API biểu diễn ID dạng string để không phụ thuộc giới hạn số nguyên an toàn của JavaScript.
- Foreign key mặc định `ON DELETE RESTRICT`; dùng archive/soft delete cho dữ liệu nghiệp vụ. Chỉ dùng `CASCADE` cho child không có ý nghĩa độc lập và không được analysis/report/audit tham chiếu.
- Timestamp nghiệp vụ dùng `DATETIME(3)`, lưu UTC và trả ISO 8601 có timezone ở API. `createdAt`/`updatedAt` bắt buộc; `archivedAt` nullable cho soft delete.
- Dữ liệu tài liệu dùng MySQL `JSON`. Collection cần query/join dùng bảng quan hệ; JSON chỉ dùng cho snapshot, metadata hoặc cấu hình có schema/version.
- Khóa chính dùng `BIGINT UNSIGNED AUTO_INCREMENT`. Danh sách dùng `JSON` hoặc bảng quan hệ riêng. Boolean khai báo `BOOLEAN` trong TypeORM và được MySQL lưu tương thích `TINYINT(1)`.
- Enum hữu hạn và ổn định dùng MySQL `ENUM`; giá trị thay đổi theo dữ liệu nghiệp vụ dùng bảng tham chiếu/versioned table.
- Geometry có spatial index bắt buộc `NOT NULL SRID 4326`. Boundary API dùng GeoJSON `[longitude, latitude]`; persistence adapter phải xử lý axis order rõ ràng và có integration test.
- Index tối thiểu cho mọi foreign key, cột ownership/status/time thường lọc, unique constraint nghiệp vụ và `RestrictedZone.geometry`. Không tạo index cho JSON nếu chưa có access pattern; khi cần dùng generated column có index và migration riêng.

### 3.8 Quan hệ và ràng buộc

- `User` 1-N `RefreshTokenSession`, `UserDrone`, `FlightPlan`, `FlightLog`; `AuditLog.actorId` tham chiếu `User`.
- `DroneModel` 1-N `UserDrone`; `UserDrone` 1-N `Battery` và `FlightPlan`; `Battery` 1-N `FlightPlan`.
- `FlightPlan` 1-N `Waypoint`, `FlightAnalysis`, `FlightLog`; `latestAnalysisId` nullable tham chiếu analysis mới nhất của chính plan.
- `SafetyRuleVersion` 1-N `FlightAnalysis`; analysis lưu thêm `ruleVersion` trong snapshot để truy vết.
- `FlightAnalysis` 1-N `AnalysisSegment`, `RiskFinding`; finding có thể tham chiếu waypoint hoặc segment liên quan.
- Foreign key `Battery -> UserDrone` dùng `ON DELETE RESTRICT`; các foreign key `FlightPlan`/analysis tạo ở M3/M5 cũng phải dùng `RESTRICT` để archive là cơ chế thay thế hard delete. M2 chỉ xác minh được ràng buộc Battery hiện hữu; các quan hệ tương lai được kiểm tra lại cùng migration M3/M5.
- `FlightLog` 1-N `PredictionMetric`; CSV point chỉ dùng bảng `FlightLogPoint` khi task MVP thực sự cần dữ liệu theo thời gian.
- Foreign key dùng `ON UPDATE RESTRICT` và `ON DELETE RESTRICT` theo mặc định. Không cascade qua analysis, report, audit hoặc dữ liệu đã công bố.
- CHECK constraint tối thiểu: health/reserve/score trong 0-100; distance, duration, speed, altitude range nghiệp vụ và cycle count không âm; `validTo >= validFrom` khi cả hai có giá trị.
- Email được normalize trước khi lưu và unique theo collation đã chọn. Geometry được validate, đúng type và SRID trước mutation; transaction bảo vệ reorder waypoint và publish version.

## 4. Luồng analysis

### 4.1 Tạo analysis

1. API xác thực user và ownership của plan.
2. Validate plan có drone, battery, Home Point và ít nhất một waypoint.
3. Tạo snapshot input gồm routeVersion, waypoint, drone/battery specs, reserve, scheduledAt.
4. Tính `inputHash`.
5. Tạo `FlightAnalysis(status=QUEUED)` và đổi plan sang `ANALYZING`.
6. Enqueue BullMQ job với analysisId; không truyền toàn bộ dữ liệu nhạy cảm qua queue nếu có thể đọc lại theo snapshot.
7. Frontend nhận analysisId và theo dõi SSE/polling.

### 4.2 Analysis worker

Các bước có thể chạy song song sau khi chuẩn hóa route:

- Geometry/distance/time engine.
- Restricted zone intersection/distance.
- Weather snapshots cho Home Point và representative points.
- Terrain sampling giới hạn.
- Battery prediction dựa trên output distance/time và weather.

Sau đó:

1. Hard rules xác định blocker.
2. Scoring rules tính điểm phần còn lại.
3. Tạo findings và recommendations.
4. Tính confidence từ freshness, completeness và provider quality.
5. Persist toàn bộ result trong transaction phù hợp.
6. Cập nhật plan `ANALYZED`; chỉ user action mới chuyển `READY`.
7. Phát event tiến độ/kết quả.

### 4.3 Stale/outdated handling

- Mỗi update waypoint hoặc input ảnh hưởng analysis tăng `routeVersion`.
- Nếu `latestAnalysis.routeVersion !== flightPlan.routeVersion`, UI hiển thị `OUTDATED`.
- Report cũ vẫn xem được nhưng không được dùng để chuyển plan sang READY.

## 5. Thiết kế calculation engine

### 5.1 Distance/time

- Dùng MySQL 8 `ST_Length(route, 'metre')` trên geometry SRID 4326 hoặc tính tổng `ST_Distance(..., 'metre')` theo segment.
- Tách từng segment để tạo timeline.
- `travelSeconds = distance / min(requestedSpeed, modelMaxSpeed)`.
- Tổng thời gian gồm travel, hover và reserve/return assumptions.
- Return-to-home mode phải được định nghĩa rõ trong input snapshot.

### 5.2 Battery prediction MVP

Mô hình rule-based, có version:

```text
usableCapacity = nominalCapacity * healthPercent
baseConsumption = flightDuration / nominalFlightDuration
adjustedConsumption = baseConsumption
  * windFactor
  * temperatureFactor
  * payloadFactor
  * climbFactor
```

Yêu cầu output:

- lower/expected/upper consumption;
- remaining battery tại từng waypoint và khi quay về;
- reserve threshold;
- confidence;
- factor breakdown.

Các hệ số phải nằm trong rule/config version, không hard-code trong UI.

### 5.3 Restricted zones

- Tạo LineString từ waypoint có thứ tự.
- Dùng `ST_Intersects` để tìm giao cắt.
- Dùng `ST_Distance(..., 'metre')` để tính khoảng cách gần nhất; `ST_Distance_Sphere` chỉ dùng cho trường hợp Point được kiểm thử rõ.
- Lọc theo `validFrom`, `validTo`, `status` và scheduledAt.
- Absolute prohibition => blocker; warning zone => finding và yêu cầu xác nhận.

### 5.4 Weather

- Adapter interface để thay provider.
- Cache key dựa trên geohash/coordinate bucket + forecast time bucket + provider.
- Lưu normalized fields: wind speed/direction, gust, rain, temperature, visibility.
- Snapshot có `fetchedAt`, `forecastAt`, `expiresAt`.
- Dự báo xa hoặc thiếu điểm dọc route làm giảm confidence.

### 5.5 Terrain MVP giới hạn

- Sampling tại waypoint và một số điểm giữa segment.
- Tính estimated ground clearance từ waypoint altitude và terrain elevation theo quy ước altitude được chọn.
- Khi không đủ dữ liệu, tạo warning và nét đứt trên profile; không suy đoán vật cản.

### 5.6 Safety Score

Thứ tự:

1. Validate dữ liệu bắt buộc.
2. Evaluate blockers.
3. Evaluate warnings và penalties.
4. Tính score 0-100.
5. Xác định status `BLOCKED`, `WARNING`, `READY_CANDIDATE`.
6. Tính confidence độc lập với score.

Score và confidence không được gộp thành một đại lượng.

## 6. API design

### 6.1 Auth

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /auth/me`
- `PATCH /users/me`

JWT access token ngắn hạn; refresh token rotation và revoke.

### 6.2 Drone/Battery

- `GET/POST /drones`
- `GET/PATCH/DELETE /drones/:id` (`DELETE` thực hiện archive)
- `POST /drones/:id/batteries`
- `PATCH/DELETE /batteries/:id`
- `GET /drone-models`

### 6.3 Flight Plan

- `GET/POST /flight-plans`
- `GET/PATCH /flight-plans/:id`
- `POST /flight-plans/:id/clone`
- `PUT /flight-plans/:id/waypoints`
- `POST /flight-plans/:id/analyses`
- `POST /flight-plans/:id/ready`
- `POST /flight-plans/:id/complete`
- `POST /flight-plans/:id/cancel`

Waypoint update gửi `expectedRouteVersion` để chống ghi đè dữ liệu cũ.

Place search dùng authenticated `GET /geocoding/search`. Web debounce 300 ms, hủy request cũ bằng
`AbortSignal`, giữ tối đa sáu kết quả và chỉ preview khi chọn. Backend gọi MapTiler server-side với
candidate pool 10, `country=vn`, `language=vi,en`, không có `bbox`; API vẫn cho caller nội bộ truyền
country ISO-2 rõ ràng khi cần opt-out quốc tế. Query strict chạy trước với `fuzzyMatch=false`; chỉ khi
candidate/ranking chưa đủ chất lượng mới chạy một fuzzy fallback cùng country scope, không
proximity, và dùng `types=poi|address` khi intent deterministic tương ứng. Query có dấu phẩy dùng
phần tên/địa chỉ đầu tiên cho fallback, không hardcode tên riêng. Tâm viewport chỉ được dùng cho tập query chung chung đã giới hạn; query địa danh cụ thể
được rank theo tên, token coverage, district/locality/region, type và provider relevance. Kết quả
strict/fallback được dedupe deterministic; score breakdown và provider position không đi ra public
DTO. Provider success rỗng trả `200 items=[]`; timeout/auth/rate-limit/network/invalid response được
sanitize thành canonical provider-unavailable response, không giả thành empty result.

### 6.4 Analysis/Report

- `GET /analyses/:id`
- `GET /analyses/:id/findings`
- `GET /flight-plans/:id/analyses`
- `POST /analyses/:id/refresh-weather` hoặc tạo analysis mới với snapshot mới.
- SSE: `GET /analyses/:id/events`

### 6.5 Flight Log

- `POST /flight-logs/manual`
- `POST /flight-logs/import`
- `GET /flight-logs`
- `GET /flight-logs/:id`
- `GET /flight-logs/:id/metrics`
- `PATCH /flight-logs/:id/quality-status`

### 6.6 Admin

- User status management.
- Versioned drone model management.
- Restricted zone CRUD/import/validation.
- Safety rule draft, preview, publish và archive.
- Audit log read-only search/filter.

## 7. Frontend structure

```text
src/
  app/
    (public)/
    (auth)/
    (app)/dashboard/
    (app)/drones/
    (app)/flight-plans/
    (app)/flight-logs/
    (admin)/admin/
  components/
    ui/
    shared/
  features/
    auth/
    drones/
    flight-plans/
    map-editor/
    analyses/
    reports/
    flight-logs/
    admin/
  lib/
    api/
    auth/
    map/
    validation/
  types/
```

### 7.1 Cấu trúc workspace ban đầu

Chỉ tạo các thư mục nền cần cho task khởi tạo; module nghiệp vụ được thêm khi task tương ứng bắt đầu.

```text
.
├─ apps/
│  ├─ web/
│  │  ├─ .env.example
│  │  ├─ src/app/
│  │  ├─ src/components/ui/
│  │  ├─ src/features/
│  │  └─ src/lib/
│  └─ api/
│     ├─ .env.example
│     ├─ src/common/
│     ├─ src/config/
│     ├─ src/modules/
│     ├─ src/database/migrations/
│     └─ test/
├─ packages/
│  ├─ contracts/src/
│  └─ config/
├─ infra/
│  └─ docker/
├─ docs/
├─ .github/workflows/
├─ package.json
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ docker-compose.yml
└─ .env.docker.example
```

`packages/contracts` chỉ chứa contract/schema thực sự dùng chung giữa web và API; không đặt domain logic hoặc tạo package dùng chung chung.

### 7.2 Flight Planner layout

- Sidebar 220-250px, collapsible.
- Top bar 56-64px với plan name, save state, outdated state và Analyze CTA.
- Map canvas chiếm phần chính.
- Waypoint panel có reorder, focus map và inline validation.
- Analysis drawer 340-420px với tabs Overview/Battery/Weather/Zones/Terrain.
- Bottom profile tùy chọn.

### 7.3 Required UI states

- Loading/skeleton phù hợp từng page.
- Empty state có CTA.
- Provider timeout/partial data.
- Analysis queued/running/failed/completed.
- Unsaved changes và outdated analysis.
- Permission denied và not found tách biệt.

## 8. Security plan

- Argon2 hoặc bcrypt cost phù hợp cho password hash.
- JWT access + refresh rotation; refresh token lưu hash.
- RBAC guard và ownership policy ở backend.
- Rate limit auth, analysis creation và upload.
- Zod/class-validator tại boundary; TypeORM repository/query builder phải dùng parameter binding.
- Upload scanning/validation, giới hạn kích thước và signed URL.
- CORS, secure cookie strategy nếu token dùng cookie, CSRF protection phù hợp.
- Audit admin action.
- Secret qua environment/secret manager; không expose service credentials cho frontend.

## 9. Testing plan

### Unit

- State machine.
- Distance/time helpers.
- Battery factor engine.
- Safety rule evaluation.
- Confidence calculation.
- CSV parser/normalizer.

### Integration

- TypeORM migration, constraints và transaction trên MySQL 8.
- MySQL 8 Spatial route-zone intersection/distance với SRID 4326.
- BullMQ job lifecycle/idempotency.
- Weather adapter cache/fallback.
- RBAC và ownership.

### E2E

- User đăng ký/đăng nhập.
- Tạo drone và battery.
- Tạo plan, thêm/reorder waypoint, lưu.
- Analyze, theo dõi tiến độ, xem report.
- Sửa route làm report outdated.
- Blocker không cho READY.
- Import flight log và xem predicted vs actual.
- User bị chặn khỏi admin và dữ liệu người khác.

## 10. Observability plan

- Request ID và analysis/job ID xuyên suốt API → queue → provider.
- Metrics: API p95, provider latency/error, job duration/failure, queue depth, cache hit rate.
- Structured logs không chứa credential/token.
- Health endpoints cho API, DB, Redis và queue.
- Dashboard vận hành tối thiểu cho Admin hoặc external monitoring.

## 11. Deployment plan

### Development

- Docker Compose: MySQL 8, Redis, object storage local-compatible, API và web tùy nhu cầu.
- Seed drone models, safety rules và restricted zones mẫu.

Biến môi trường database cho local:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USERNAME=root
DB_PASSWORD=
DB_DATABASE=skyroute_db
```

### Production MVP

- Web và API deploy riêng.
- Managed MySQL 8 phải hỗ trợ InnoDB, JSON, spatial types/functions và spatial index.
- Managed Redis hoặc Redis ổn định cho BullMQ.
- S3-compatible storage.
- Nginx/reverse proxy nếu hạ tầng yêu cầu.
- CI: install → lint → type-check → unit/integration → build → migration check.

## 12. Thứ tự triển khai

Các chặng dưới đây đều thuộc MVP; ký hiệu `M` tránh nhầm với “Giai đoạn 2” là phạm vi sản phẩm sau MVP trong `spec.md`.

1. `M0 — Repository foundation`: workspace, strict TypeScript, CI, Docker, MySQL 8/TypeORM/`mysql2`, Redis, config, logging và health check.
2. `M1 — Identity`: Authentication, User, refresh session, RBAC, ownership foundation và app shell được bảo vệ.
3. `M2 — Device data`: Drone Model seed/read, User Drone, Battery và archive rules.
4. `M3 — Flight Plan domain`: schema, state machine, waypoint transaction, routeVersion, clone và ownership.
5. `M4 — Route workspace`: MapLibre editor, MySQL 8 Spatial LineString, distance/time, return-to-home rule và route timeline.
6. `M5 — Analysis platform`: immutable snapshot, BullMQ, idempotency, SSE/polling và error handling.
7. `M6-M8 — Risk inputs`: Restricted Zones, Weather Snapshot và Terrain ở mức MVP giới hạn. Ba nhóm có thể triển khai song song sau `M5`.
8. `M9 — Battery Prediction`: phụ thuộc route calculation, drone/battery profile và weather normalization.
9. `M10 — Safety and Report`: hard rules, scoring, findings, confidence, READY guard và Risk Report.
10. `M11 — Flight Log`: nhập tay/CSV, object storage, normalization và predicted vs actual.
11. `M12-M13 — Operations`: Admin/Audit và dashboard/điều hướng nghiệp vụ.
12. `M14-M15 — Completion`: security, reliability, accessibility, observability, E2E, tài liệu và release.

### 12.1 Dependency chính

```text
M0 -> M1 -> M2 -> M3 -> M4 -> M5
                         M5 -> M6/M7/M8
M2 + M4 + M7 + M5 -> M9
M5 + M6 + M7 + M8 + M9 -> M10
M10 -> M11
M1 + M2 + M6 + M10 -> M12
M0-M13 -> M14 -> M15
```

Không bắt đầu Safety Rule Engine trước khi contract finding của zones, weather, terrain giới hạn và battery ổn định. Không bắt đầu predicted vs actual trước khi analysis snapshot và metric dự đoán đã bất biến.

### 12.2 Task đầu tiên

Task đầu tiên là `M0.1 — Khởi tạo workspace cho apps/web và apps/api` trong `tasks.md`. Đây là dependency trực tiếp của toàn bộ phần còn lại và chỉ tạo khung chạy tối thiểu, chưa triển khai nghiệp vụ.

## 13. Rủi ro kỹ thuật và giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| Dữ liệu vùng hạn chế không đầy đủ | Hiển thị nguồn/freshness/disclaimer; hỗ trợ version/import admin. |
| Weather API timeout hoặc chi phí cao | Cache theo location-time, timeout, retry, provider adapter và partial result. |
| Battery prediction thiếu chính xác | Range + confidence + factor breakdown; lưu formula version; kiểm chứng bằng log. |
| Route/report không nhất quán | routeVersion + inputHash + immutable analysis snapshot. |
| Map editor phức tạp | Triển khai waypoint cơ bản trước; giới hạn feature drawing trong MVP. |
| Job chạy trùng | Idempotency key theo planId + routeVersion + inputHash. |
| Admin sửa rule làm thay đổi lịch sử | Versioned publish; report gắn ruleVersion. |
| Scope creep | Chỉ thực hiện task có trong `tasks.md`; mọi đề xuất ngoài MVP phải quay lại quy trình quản lý thay đổi. |

## 14. Điều kiện hoàn tất MVP

MVP hoàn tất khi toàn bộ tiêu chí nghiệm thu trong `spec.md` mục 11 đạt, E2E chính pass, không có lỗ hổng RBAC/ownership đã biết, report có truy vết dữ liệu và hệ thống xử lý được provider thiếu dữ liệu mà không đưa ra kết luận sai.

## 15. Giai đoạn 2 được phê duyệt — Flight Plan Template Core

### 15.1 Phạm vi và dependency

Template Core phụ thuộc trực tiếp vào Identity/ownership (`M1`), Drone/Battery lifecycle (`M2`), Flight Plan/Waypoint transaction và validation (`M3-M4`) cùng app shell/query provider hiện có. Các acceptance task M15 không phải dependency kỹ thuật của phạm vi này. Phase 1B bổ sung publish/unpublish và public discovery có kiểm soát; marketplace, rating/review/favorite/trending và mọi social interaction vẫn ngoài phạm vi.

### 15.2 Data model và tính bất biến

- `FlightPlanTemplate`: metadata và lifecycle gồm `id`, `ownerId`, `sourceFlightPlanId`, `currentVersionId`, `name`, `description`, `status`, `publishedAt`, `archivedAt`, `deletedAt`, `createdAt`, `updatedAt`.
- `FlightPlanTemplateVersion`: `id`, `templateId`, `versionNumber`, `reservePercent`, `createdAt`; unique `(templateId, versionNumber)`. Version là immutable.
- `FlightPlanTemplateVersionWaypoint`: `id`, `versionId`, `order`, `geometry POINT SRID 4326`, `altitudeMeters`, `speedMps`, `hoverSeconds`, `type`; unique `(versionId, order)`.
- `FlightPlan.sourceTemplateId` và `sourceTemplateVersionId` nullable ghi provenance. Foreign key dùng `ON DELETE SET NULL`; archive/soft delete không phá liên kết.
- Snapshot route chỉ tồn tại trong version. Phase 1B chưa có endpoint sửa route hoặc tạo version mới; metadata/lifecycle update không thay đổi version.
- Template không giữ foreign key đến drone/pin và không giữ scheduled time, analysis, report hoặc provider snapshot.

Migration Phase 1B là forward-only: thêm lifecycle, bảng version/version-waypoint và provenance version; backfill mỗi template hiện có thành `DRAFT` version 1, copy route cũ, đặt `currentVersionId`, sau đó loại bỏ nguồn waypoint cũ. Không record nào tự publish. `down()` phải khôi phục snapshot hiện hành vào cấu trúc Phase 1A trước khi gỡ object mới.

### 15.3 Backend contract

- `POST /flight-plan-templates` — tạo snapshot từ `{ sourceFlightPlanId, name, description? }`.
- `GET /flight-plan-templates` — public discovery chỉ `PUBLISHED`, hỗ trợ `page`, `pageSize`, `search`.
- `GET /flight-plan-templates/mine` — list của owner ở mọi lifecycle chưa soft-delete.
- `GET /flight-plan-templates/:id` — owner xem template của mình; non-owner chỉ xem `PUBLISHED`, cùng current version route.
- `PATCH /flight-plan-templates/:id` — chỉ cập nhật `name`/`description`.
- `POST /flight-plan-templates/:id/publish` — owner xác nhận công bố `DRAFT -> PUBLISHED`.
- `POST /flight-plan-templates/:id/unpublish` — owner đưa `PUBLISHED -> DRAFT`.
- `POST /flight-plan-templates/:id/archive` — owner đưa `DRAFT/PUBLISHED -> ARCHIVED`; không hard delete.
- `POST /flight-plan-templates/:id/use` — tạo Flight Plan mới từ `{ name, userDroneId, batteryId, scheduledAt, reservePercent?, waypoints? }`; `waypoints` mặc định là snapshot và chỉ được gửi khi user chỉnh bản prefill trong wizard.

Controller dùng Zod validation tại boundary; service lấy principal từ auth, không nhận owner/status tùy ý từ client. Public response dùng DTO riêng và không chứa source plan/owner email/private resource. Mutation luôn owner-only; non-owner chỉ detail/use khi `PUBLISHED`. Create-from-template khóa đúng current version trong transaction, tái sử dụng Flight Plan validation và ghi cả template/version provenance; kết quả luôn là `DRAFT`, `routeVersion = 1`, không sao chép READY provenance hoặc analysis. Drone/pin được resolve bằng `principal.userId`; source Flight Plan và template author không tham gia operational dependency resolution.

`GET /drones` trả thêm `flightPlanSpecification` public-safe. Resolver canonical chấp nhận custom configuration có positive finite `maxSpeedMps`, hoặc standard configuration có Drone Model `ACTIVE`, chưa archive và positive finite `maxSpeedMps`. Response giúp selector disable sớm nhưng mọi route write và template use vẫn chạy lại resolver trong transaction; model bị archive/inactive hoặc specification thiếu trả `DRONE_SPECIFICATION_UNAVAILABLE`.

### 15.4 Frontend UX

- Routes: `/flight-plan-templates`, `/flight-plan-templates/[id]`, `/flight-plan-templates/[id]/use`.
- Flight Plan list cung cấp action mở dialog “Lưu thành mẫu”; dialog chỉ nhận metadata và không làm thay đổi plan nguồn.
- Template list có tab “Khám phá” và “Mẫu của tôi”, query key `public`/`mine` tách biệt, loading/empty/error/retry/search/pagination; private cache bị xóa khi auth session đổi.
- Owner detail có metadata edit, publish privacy confirmation, unpublish và archive với double-submit lock. Public detail chỉ đọc, có disclaimer và không render private actions.
- Detail dùng MapLibre route preview read-only và danh sách waypoint có label/units; không cung cấp chỉnh sửa route snapshot.
- Use route tái sử dụng `FlightPlanWizard`; form được prefill name/reserve/waypoints từ template nhưng yêu cầu user chọn drone, battery và thời gian hiện hành. Final submit gọi endpoint `/use` đúng một lần, sau đó invalidates template/flight-plan/dashboard caches và điều hướng đến Flight Plan mới.
- Drone selector giữ owned active inventory nhưng disable item không có flight-plan specification hợp lệ, hiển thị hành động về `/drones`; lỗi race `DRONE_SPECIFICATION_UNAVAILABLE` quay về field drone, giữ nguyên route/form và không lộ backend message. Auth session đổi phải xóa drone/battery/private-template cache trước khi account mới render.

### 15.5 Testing và acceptance

- Unit/API integration: DTO privacy, lifecycle transition/idempotency, owner/non-owner matrix, source completeness, immutable version, metadata-only update, archive, active drone/battery, mismatch, speed limit, transaction rollback và template/version provenance.
- Migration verifier: tables, columns, types, indexes, unique/FK/check constraints và safe down order.
- Frontend: public/mine tabs, cache isolation, lifecycle badges/actions, privacy confirmation, public detail/disclaimer, use wizard prefill, validation/error mapping, submit lock và permission boundary.
- E2E/runtime hai tài khoản: A tạo DRAFT (B không thấy), A publish (B discover/detail/use), B không mutation được, A unpublish (B mất quyền), route/version bất biến và plan mới không có copied analysis.
- Completion requires format check, lint, strict type-check, focused/full tests, migration check, production build and manual browser QA when available.

### 15.6 Phase 2A discovery data model

- `FlightPlanTemplate.category`: enum `SCENIC | COASTAL | MOUNTAIN | URBAN | OTHER`, non-null default `OTHER` để tương thích template cũ.
- `FlightPlanTemplate.locationLabel/locality/region`: nullable presentation metadata. Backend reverse-geocode route centroid tối đa một lần khi create hoặc publish nếu còn thiếu; lỗi provider được log an toàn và không chặn lifecycle.
- `FlightPlanTemplateVersion.routeDistanceMeters`, `routeDurationSeconds`, `waypointCount`, `centroidLatitude`, `centroidLongitude`, `routeBounds`: immutable summary tính từ waypoint snapshot. Duration gồm outbound, return-to-home và hover theo route calculation hiện hành.
- Migration backfill summary bằng dữ liệu waypoint nội bộ, không gọi geocoder. Location cũ để null nếu không có nguồn authoritative.
- Index phục vụ query thật: public status/published/id, public status/category/published/id và numeric summary filters. Index `flight_plans.source_template_id` hiện có được dùng cho usage aggregate.

### 15.7 Phase 2A discovery API/query

`GET /flight-plan-templates` mở rộng bằng `q`, `category`, `minDistanceMeters`, `maxDistanceMeters`, `minDurationSeconds`, `maxDurationSeconds`, `sort=NEWEST|MOST_USED`, `page`, `pageSize`. Zod whitelist toàn bộ enum/range; pageSize tối đa 100. `q` tìm name/location fields bằng MySQL collation, không đưa raw sort vào SQL.

Query public join owner presentation và current version summary một lần, aggregate `COUNT(flight_plans.source_template_id)` trong SQL, không load Flight Plan/waypoint rồi count ở Node. `NEWEST` dùng `published_at DESC, id DESC`; `MOST_USED` dùng aggregate DESC rồi publish/id tie-break. Count/pagination giữ intersection của mọi filter. `GET /mine` giữ search/page contract Phase 1B.

Summary DTO trả `author.displayName`, category, location, route summary, `useCount`, centroid/bounds và waypoint count; không trả full waypoint. Detail endpoint tiếp tục trả full route. `MOST_SAVED` không có trong enum/UI cho tới khi Phase 2B có saved persistence thật.

### 15.8 Phase 2A location enrichment

Geocoding provider có reverse lookup từ centroid. Template service gọi best-effort ngoài list query; không có N+1 provider call trong discovery. Kết quả allowlist `displayName/locality/region`; provider timeout/config/network failure trả fallback location null, không rollback template hoặc publish. Search vẫn hoạt động theo title và với những template đã có location metadata.

### 15.9 Phase 2A frontend

- Query state public được parse/serialize canonical vào URL; default không tạo query thừa, invalid param về safe default.
- Shared debounce 300 ms và TanStack Query AbortSignal ngăn request từng phím/stale overwrite; query key chứa toàn bộ filter canonical và giữ previous data.
- UI tách toolbar, active filters, cards, pagination và lazy MapLibre discovery map. Map chỉ visualize centroid của page hiện tại, marker/card có selected state, không query theo viewport và không remount khi data đổi.
- Category cũng được thêm vào create/edit owner metadata. Public card bỏ badge PUBLISHED dư thừa, hiển thị author/location/category/distance/duration/waypoints/usage thật.

### 15.10 Phase 2A testing

API tests bao phủ validation, search/location/category/range combinations, deterministic sorts, usage aggregate, pagination, public-only/privacy và location fallback. Web tests bao phủ URL/debounce/cancel/query key, filter chips/reset, pagination, card/map sync, map lifecycle, empty/error/loading, responsive semantics và Phase 1B regression. Runtime dùng nhiều owner/template/provenance fixture, đo request count và dọn dữ liệu QA.

### 15.11 Phase 2B personal library data model

- `SavedFlightPlanTemplate`: `id BIGINT UNSIGNED`, `userId`, `templateId`, `createdAt`; unique `(userId, templateId)`, index `templateId`, FK user `ON DELETE CASCADE`, FK template `ON DELETE RESTRICT`. Đây là persistence duy nhất cho Save/Favorite.
- `FlightPlanTemplate.pendingVersionId` nullable dùng composite FK `(pendingVersionId, id) -> (version.id, version.templateId)`, bảo đảm pending thuộc đúng template. `FlightPlanTemplateVersion.sourceFlightPlanId` nullable ghi nguồn snapshot owner-only. `currentVersionId` tiếp tục là version public/current ổn định.
- Thêm index `flight_plans(ownerId, sourceTemplateId, createdAt, id)` cho Used library. Không tạo bảng used; archived Flight Plan vẫn được tính như lịch sử đã tạo.
- Migration không backfill save/count giả, không đổi lifecycle/current version và không xóa dữ liệu. Down chỉ hợp lệ sau khi pending pointer và saved relation được gỡ theo đúng thứ tự FK.

### 15.12 Phase 2B library query và API

- `PUT /flight-plan-templates/:id/save` và `DELETE /flight-plan-templates/:id/save` là explicit idempotent commands; save khóa template, yêu cầu non-owner và `PUBLISHED`, unique constraint xử lý concurrency.
- `GET /flight-plan-templates/saved` trả active saved `PUBLISHED` của current user, search/page/pageSize, `savedAt`, summary public-safe và count/flag trong một query.
- `GET /flight-plan-templates/used` group Flight Plan provenance của current user theo template, trả `lastUsedAt`, `timesUsedByCurrentUser`, last version và related plan thuộc user. Template unavailable không expose current private detail/route.
- Discovery/detail/mine bổ sung `saveCount`, `savedByCurrentUser`, `usedByCurrentUser`; sort thêm `MOST_SAVED` với deterministic tie-break. Aggregate dùng correlated/grouped SQL, không load relation collection hoặc gọi status endpoint từng card.
- Save row được giữ khi unpublish/archive; saved query lọc visibility. Unsave được phép idempotent kể cả template hiện không public để user có thể xóa preference qua direct API.

### 15.13 Phase 2B version lifecycle

- `POST /flight-plan-templates/:id/versions` nhận duy nhất `sourceFlightPlanId`; service khóa template owner, từ chối khi đã có pending, snapshot route hoàn chỉnh từ active Flight Plan của owner và cấp `MAX(versionNumber)+1` trong transaction được bảo vệ bởi lock + unique constraint.
- `GET /flight-plan-templates/:id/versions` và `GET /flight-plan-templates/:id/versions/:versionId` owner-only, trả lightweight history/preview; không trả `sourceFlightPlanId` ra public contract.
- `POST /flight-plan-templates/:id/versions/:versionId/publish` chỉ chấp nhận pending hiện hành. Với template `PUBLISHED`, transaction đổi current pointer, clear pending và giữ status; với template private, owner tiếp tục dùng lifecycle publish hiện có cho current version.
- `DELETE /flight-plan-templates/:id/versions/:versionId` chỉ discard pending; current, historical và version đã được Flight Plan tham chiếu không bị xóa.
- Reverse location cho route mới chạy best-effort trước publish; chỉ khi publish mới cập nhật location presentation. Provider lỗi không chặn pointer transition.

### 15.14 Phase 2B frontend và cache

- Shared semantic `Tabs` điều khiển URL `tab=discover|mine|saved|used`; reload/back-forward giữ tab, đổi tab/page/search không gây request storm. Mobile cho phép tabs cuộn ngang không làm page overflow.
- Query keys: `all`, `discovery(filter)`, `mine(filter)`, `saved(filter)`, `used(filter)`, `detail(id)`, `versions(id)`, `version(id, versionId)`. Protected cache hiện hành xóa toàn bộ private library khi session đổi.
- `TemplateSaveButton` chỉ render cho non-owner public template, dùng bookmark icon, accessible label/pressed state, submit lock và không dùng destructive styling cho Unsave. Mutation invalidates discovery/detail/saved đúng phạm vi.
- Saved/Used có component, loading/empty/error/retry/pagination riêng. Unavailable Used item không có “Dùng lại” hoặc link private detail; có thể mở Flight Plan liên quan của current user.
- Owner detail tách metadata, version panel, source-plan chooser, read-only preview, discard và publish confirmation nêu rõ tọa độ mới sẽ public. Không nhúng Route Editor hoặc mutate Flight Plan nguồn.

### 15.15 Phase 2B testing và review gate

Migration/schema tests kiểm tra table/FK/index/unique/pending pointer/down order. API tests bao phủ idempotency/race, visibility, cross-user isolation, saved/used pagination, unavailable privacy, version create/publish/discard concurrency và V1/V2 provenance. Web tests bao phủ semantic tabs/URL, save state/cache/account isolation, distinct states, owner version workflow, responsive/a11y và wizard/discovery regressions. Runtime hai account xác minh DB rows, Save persistence, cancel wizard không tạo Used, plan persisted tạo Used, publish V2 giữ plan V1 và use mới trỏ V2. Phase 2B dừng trước rating/review/media/recommendation và chỉ được đánh dấu hoàn tất khi full validation, migration/runtime và browser QA khả dụng đều có bằng chứng.

### 15.16 Phase 2C responsibility và metric contract

- Discovery/Mine/Saved orchestration thuộc list page; shared results/card owns template summary presentation; Used giữ component riêng vì trả historical user metric. Detail owns permission-aware actions/metadata; Version panel owns pending lifecycle; Map canvas owns MapLibre lifecycle.
- Backend `template-library-metrics.ts` là source duy nhất cho count/current-user flags. `saveCount` đếm saved relation; `useCount` đếm persisted Flight Plan provenance, gồm archived rows còn tồn tại. Không materialized counter hoặc tracking table.
- Response mapper chuẩn hóa `useCount`, `saveCount` và flags cho list/detail/mine/saved. Used response giữ `timesUsedByCurrentUser`; không dùng current template version để mô tả historical version.
- Không cần migration, dependency hoặc environment mới. Phase 2C chỉ đổi coordinated API/frontend field `usageCount -> useCount`; database aggregate và `MOST_USED` không đổi.

### 15.17 Phase 2C frontend presentation và request lifecycle

- Shared metric presenter dùng cùng copy/count ở card và detail. Discovery không render badge `PUBLISHED`; Mine vẫn render lifecycle status. Used ưu tiên metric current user.
- Initial query dùng skeleton. Pagination/filter refetch chỉ giữ previous data khi previous/current query cùng tab và cùng response shape; không reuse Saved data cho Used. Error copy phân biệt Discovery/Mine/Saved/Used/Detail; filtered-empty có action xóa bộ lọc, library empty có CTA đúng tab.
- URL serializer xóa parameters không thuộc tab, reset page khi tab/search/filter/sort đổi và sửa page vượt range sau mutation. Tabs/filters/actions wrap hoặc scroll trong component, không tạo horizontal page overflow.

### 15.18 Phase 2C query/cache matrix

- Query key roots tách `public`, `mine`, `saved`, `used`, `detail`, `versions`; không dùng prefix collision giữa detail và version.
- Save/Unsave: public + saved + detail. Use thành công: public + mine + used + detail. Metadata: public + mine + saved + used + detail. Publish/unpublish/archive: public + mine + saved + used + detail. Publish/discard/create version: versions/version; publish version bổ sung public + mine + saved + used + detail.
- Auth logout/session invalidation xóa mọi Template query vì public response có `savedByCurrentUser/usedByCurrentUser`. Không clear query không liên quan trong mutation Template.

### 15.19 Phase 2C validation và review gate

API tests khóa metric semantics, summary/detail equality, deterministic pagination, visibility và version/provenance regression. Web tests khóa card/detail copy, distinct states, background fetch, scoped invalidation, account isolation, URL/page boundaries, responsive/a11y và map lifecycle. Runtime dùng creator cùng hai consumer trong database tạm, kiểm tra count/flags/provenance và cleanup. Full validation/build/verifiers chạy sau docs/code; browser QA được ghi riêng là manual hay automated. Sau Phase 2C phải dừng trước Phase 3.

### 15.20 Phase 3A domain và schema

- Mở rộng `flight_plan_template_version_waypoints` bằng `poi_type ENUM('VIDEO','PHOTO','SCENIC')`, `poi_title VARCHAR(160)` và `poi_description VARCHAR(1000)`, đều nullable. Check constraint yêu cầu cả ba null khi không có POI và type/title hợp lệ khi có POI. Không tạo table/index/search mới.
- `FlightPlanTemplateVersionWaypoint` là source duy nhất. `hoverSeconds` vẫn là route operational và đã tham gia duration; không thêm recommended hover. HOME được phép có POI. Version cũ giữ null, không backfill giả.
- Response waypoint dùng nested `poi`; list/detail/version summary có `poiCount` derive từ waypoint current/pinned version. Summary query dùng correlated aggregate trong cùng request, không per-card/per-waypoint request.

### 15.21 Phase 3A command, authorization và immutability

- `PATCH /flight-plan-templates/:id/versions/:versionId/waypoints/:waypointId/poi` nhận `{ poi: { type, title, description } | null }`. DTO strict, trim/length/enum validation; service khóa template owner và chỉ cho version bằng `pendingVersionId`.
- Wrong template/version/waypoint bị che bằng not found; current, published hoặc historical version trả state conflict. Mutation chỉ cập nhật ba cột POI, không replace waypoint, không đổi geometry/order/route summary và không chạm Flight Plan nguồn.
- Publish pending giữ transaction/concurrency hiện có, chuyển current pointer và làm POI public. Confirmation nêu tọa độ cùng nội dung điểm nổi bật được chia sẻ. V1 và Flight Plan provenance cũ không live-sync.

### 15.22 Phase 3A frontend và cache

- Feature-local `TemplatePoiPresentation` ánh xạ enum sang “Điểm quay”, “Điểm chụp ảnh”, “Điểm ngắm cảnh”; không dùng raw enum hoặc registry status toàn cục.
- Public detail có section theo waypoint order; card chỉ hiển thị `poiCount`. Owner version panel render editor nhẹ cho pending version, dialog RHF/Zod, inline/form error, submit lock và clear metadata không xóa waypoint.
- Route preview nhận selected waypoint và callback marker/list nhưng không drag hoặc đổi geometry. POI props cập nhật source/marker hiện có, không remount MapLibre và không phát API request khi select.
- Update POI invalidates đúng version detail, version list và owner detail khi cần; publish version tiếp tục invalidates Discovery/Mine/Saved/Used/Detail/Versions. Không invalidate Flight Plan hoặc Analysis cache.

### 15.23 Phase 3A use-template, safety và validation

- POI không copy vào Flight Plan schema. Use-template tiếp tục copy operational route; sau create, Template Version pinned là nguồn historical POI. Restricted Zones hiện hành, weather, Safety Rules, battery và Analysis mới vẫn chạy độc lập.
- Migration tests khóa nullable/backward compatibility/down; API tests khóa CRUD/clear/ownership/IDOR/immutability/public DTO/count/metrics/provenance. Web tests khóa editor/read-only/public presentation/XSS/cache/map selection/no remount/wizard regression.
- Runtime creator + consumer xác minh V1 public, V2 pending private, publish V2, plan cũ V1, plan mới V2, counts và cleanup. Full validation/build/verifiers/browser QA nếu khả dụng phải được ghi bằng chứng. Sau Phase 3A dừng trước media/verified/social phases.

### 15.24 Phase 3B media domain và schema

- Tạo `flight_plan_template_media` thuộc Template root, dùng `BIGINT UNSIGNED`, metadata sanitized, `card_storage_key`, `full_storage_key`, dimensions/byte sizes, alt/caption, `sort_order`, timestamps và unique `(template_id, sort_order)`.
- `flight_plan_templates.cover_media_id` nullable tham chiếu composite `(media.id, media.template_id)` để Cover không thể trỏ sang Template khác. Delete media clear Cover trong transaction trước khi xóa row; archive Template giữ media.
- Media không version hóa route. Đổi Cover/metadata/order không tạo version và không chạm POI, Flight Plan provenance hoặc analysis. POI-specific association defer Phase 3B.1 vì identity waypoint chỉ ổn định trong từng immutable version.

### 15.25 Phase 3B processing, storage và delivery

- Config tập trung: JPEG/PNG/WebP tĩnh, 8 MiB/file, 8 ảnh/Template, 12.000 px/chiều, 40 MP. `sharp` là dependency API trực tiếp để decode với `limitInputPixels`, rotate theo orientation, strip metadata qua re-encode và tạo WebP `CARD` 960×540 + `FULL` 2400×2400.
- Không lưu raw original. Declared MIME, filename extension và decoded format phải khớp; SVG/animated/unsupported/corrupt bị reject. Technical metadata chỉ do server derive.
- Reuse `objectStorage` S3-compatible config/client factory hiện có qua Template-specific storage adapter. Keys do server tạo; bucket private. API trả presigned GET URL TTL 300 giây sau authorization, không persist URL hoặc expose key.
- Upload xử lý đồng bộ vì tối đa 8 MiB/8 ảnh. Hai variant storage thành công trước DB insert; bất kỳ storage/DB/race failure nào phải cleanup keys đã tạo. Không tạo queue/status mới.
- ClamAV hiện gắn chặt Flight Log quarantine/provenance. Phase 3B không import service Flight Log; decoder + deterministic re-encode là content boundary của ảnh. Việc trích scanner dùng chung chỉ thực hiện ở change riêng nếu có contract media-wide.

### 15.26 Phase 3B API, privacy và lifecycle

- `POST /flight-plan-templates/:id/media` multipart một file + alt/caption; owner-only, DRAFT/PUBLISHED/HIDDEN mutable, ARCHIVED blocked.
- `PATCH /flight-plan-templates/:id/media/:mediaId`, `PUT /cover`, `PUT /media/order`, `DELETE /media/:mediaId` là commands strict, kiểm owner/template/media và transaction lock.
- List/detail response được enrich bởi presenter: list chỉ Cover, detail Cover + Gallery. Owner xem private media; non-owner chỉ `PUBLISHED`. Signed URLs có stale exposure tối đa 5 phút sau unpublish/archive.
- Metadata plain text, không raw HTML. Public response exclude keys/bucket/processor details. Existing publish remains media-optional nhưng mọi media đã upload có alt text hợp lệ.

### 15.27 Phase 3B frontend và cache

- Shared `FileDropzone` xử lý multi-select, client preflight MIME/size/count và upload tuần tự có trạng thái/retry; backend vẫn authoritative.
- Detail owner compose `TemplateMediaGalleryManager`: thumbnail, Cover badge, edit dialog RHF/Zod, Set Cover, explicit move controls và remove confirmation. Public detail compose Gallery/lightbox Dialog với accessible title, Escape/focus return; không hover-only controls.
- Discovery/Mine/Saved cards render Cover ratio ổn định, lazy loading và route fallback khi thiếu/lỗi ảnh. Gallery không được đưa vào summary payload.
- Mutation matrix: upload/metadata/reorder -> detail + mine; cover/remove -> public + mine + saved + detail; lifecycle tiếp tục invalidates toàn template list/detail. Không invalidate Used provenance, Flight Plans hoặc Analysis.

### 15.28 Phase 3B testing và review gate

- Migration/schema tests khóa nullable backward compatibility, composite Cover ownership, order/FK/down. Processor tests khóa formats, spoof/SVG/corrupt/pixels/orientation/EXIF stripping và variants.
- Storage tests khóa server keys, signed URLs, cleanup trên partial upload/DB failure/delete. API tests khóa ownership/IDOR/status/gallery limit/concurrency/cover/order/public DTO/privacy/counters/version/POI regressions.
- Web tests khóa uploader, metadata, cover/order/remove, fallback, lightbox/focus/keyboard/alt, responsive structure, cache và không object URL leak/N+1 metadata.
- Runtime dùng owner + viewer, MinIO private bucket và database tạm: upload A/B/C, Cover B, reorder C/B/A, publish/public, unpublish/private, republish, delete Cover, counters/provenance unchanged và cleanup fixture. Full validation/build/verifiers/browser QA được ghi bằng chứng; dừng trước Phase 3C.

### 15.29 Phase 3C canonical domain và metric

- Canonical confirmation là `FlightLogQualityStatus.CONFIRMED`, được owner tạo qua workflow hiện có sau analysis/actual-data eligibility; CSV còn yêu cầu scan sạch và processing hoàn tất. `INCOMPLETE`, `INVALID` và Flight Log đã archive không được tính.
- `confirmedFlightCount` dùng đơn vị `COUNT(DISTINCT flight_plans.id)`, không phải số Flight Log. Chain bắt buộc là `flight_logs.flight_plan_id -> flight_plans.source_template_id + source_template_version_id`; không geometry matching, backfill suy đoán, boolean verified hay manual increment.
- `useCount` giữ nguyên contract đếm Flight Plan persisted, kể cả archived plan. Confirmed count giữ historical plan contribution khi plan archive nhưng mất contribution nếu không còn confirmed log active.

### 15.30 Phase 3C query, index và version metrics

- Mở rộng aggregate subquery hiện có bằng `EXISTS`/`COUNT DISTINCT` trên Flight Log; list public/mine/saved/used và detail lấy metric trong bounded query, không load entities/telemetry và không N+1.
- Thêm composite index `flight_logs(flight_plan_id, quality_status, archived_at)` bằng migration forward-only; các index provenance Template/Version trên `flight_plans` đã tồn tại và được tái sử dụng. Không tạo bảng/cột counter.
- Template summary/detail trả total theo `source_template_id`. Owner version list/detail trả count theo exact `source_template_version_id`; V2 bắt đầu 0 dù V1 đã có evidence.

### 15.31 Phase 3C API, privacy và safety

- Public-safe summary/detail thêm `confirmedFlightCount: number >= 0`; version owner DTO thêm cùng field cho exact version. Không expose consumer, Flight Plan/Flight Log IDs, telemetry, file metadata hoặc analysis reference.
- Provenance chỉ do use-template service gán, không nhận từ DTO create/update. Flight Log ownership và immutable mapping sau confirmation tiếp tục là boundary authorization.
- Metric hoàn toàn presentation/read-model; không được nhập vào Analysis, readiness, score, Restricted Zones, weather, terrain, Safety Rules hoặc Drone/Battery validation.

### 15.32 Phase 3C frontend và cache

- Component metric dùng presentation trung tính: `N chuyến bay đã xác nhận`; detail có mô tả rõ đây là historical evidence trên SkyRoute, không phải safety/legal approval. Không dùng shield/check xanh như certification.
- Flight Log confirm và mark-invalid invalidate Flight Log detail/list cùng toàn bộ Template metric-bearing public/mine/saved/used/detail namespaces. Không realtime; thay đổi từ account khác xuất hiện khi refetch/reload.
- Version panel hiển thị count từng version để owner không hiểu total Template là evidence của current version.

### 15.33 Phase 3C testing và review gate

- API tests phủ zero/use-only/incomplete/invalid/confirmed/duplicate-log/distinct-plan/non-template/version V1-V2/privacy/provenance và aggregate SQL. Migration verifier kiểm tra index mới.
- Web tests phủ card/detail/version wording, zero/positive counts, disclaimer, no certification semantics và cache invalidation sau confirm/invalid.
- Runtime verifier dùng MySQL development fixture biệt lập để chứng minh count transitions và cleanup; full format/lint/typecheck/tests/build/verifiers/browser QA nếu khả dụng phải được ghi bằng chứng. Sau Phase 3C dừng trước Phase 4 rating/review/comment/moderation/recommendation.

### 15.34 Phase 4A rating schema và lifecycle

- Tạo `flight_plan_template_ratings` với `BIGINT UNSIGNED` id/template/version/user, `TINYINT UNSIGNED` score, `DATETIME(3)` timestamps, unique `(user_id, template_id)`, check 1-5 và FK `RESTRICT` để giữ provenance.
- Index unique đã phục vụ user/template lookup; bổ sung `(template_id, score)` cho aggregate và `template_version_id` cho provenance. Không tạo counter trên Template hoặc snapshot identity.
- Rating cũ giữ khi Template unpublish/archive. Create/update chỉ cho `PUBLISHED`; delete by current user luôn cho phép khi row tồn tại.

### 15.35 Phase 4A eligibility và authorization

- `FlightPlanTemplateRatingService` là source duy nhất cho eligibility. Service dùng bounded aggregate/EXISTS trên Flight Plan current user theo exact template/version; không load geometry/waypoints.
- Response context gồm `canRate`, reason tối thiểu `NOT_USED|OWN_TEMPLATE|TEMPLATE_NOT_AVAILABLE`, `hasUsedTemplate`, `hasConfirmedFlight`, eligible versions theo `MAX(flight_plan.created_at)` và current `myRating`.
- Confirmed metadata reuse predicate Phase 3C: active `CONFIRMED` Flight Log gắn eligible plan. Không yêu cầu confirmed để rate và không duplicate confirmation rules.
- PUT derive user từ principal, validate score/version, lock Template, recheck `PUBLISHED`, owner policy và exact used version. Unique constraint + transaction chống duplicate. DELETE không nhận ratingId nên giảm IDOR surface.

### 15.36 Phase 4A aggregate và API

- Mở rộng Template metric query hiện có bằng independent correlated subquery `AVG(score)`/`COUNT(*)`; không join ratings với Save/FlightPlan/FlightLog để tránh Cartesian multiplication.
- Summary DTO thêm `averageRating: number | null`, `ratingCount: number`. Detail thêm authenticated `myRating` và `ratingEligibility`; không expose user IDs, individual rating của người khác hoặc private plan/log data.
- API dùng `PUT /flight-plan-templates/:id/rating` cho create/update idempotent và `DELETE /flight-plan-templates/:id/rating` cho own rating. Detail hiện có gộp aggregate/context để tránh ba request detail/eligibility/my-rating.

### 15.37 Phase 4A frontend và cache

- Shared summary presenter hiển thị `★ average (count)` hoặc “Chưa có đánh giá”; không render eligibility trên card. Detail compose feature-local rating panel thay vì phình component orchestration hiện có.
- Rating input dùng semantic radiogroup 1-5 sao, label tiếng Việt, version selector chỉ gồm eligible versions, submit lock, inline/form error và delete confirmation. Copy nêu rating không phản ánh an toàn/pháp lý.
- Rating mutation invalidates public/mine/saved/detail và rating-bearing cache. Template cache vốn auth-sensitive nên session change xóa myRating/eligibility; không invalidate Flight Plan/Analysis.

### 15.38 Phase 4A testing và review gate

- Migration/API tests phủ constraints, CRUD/idempotency/race, owner/unused/version spoof/status, aggregate precision/zero/privacy, multi-user, V1/V2 và confirmed metadata.
- Web tests phủ summary zero/positive, eligibility reasons, accessible star input, create/edit/delete/version context, cache/account isolation, error/loading và no safety semantics.
- Runtime verifier dùng creator + hai consumer trong MySQL tạm: never-used, persisted use, rate/update, second user, delete, confirmed metadata, publish V2, unpublish/republish, privacy/query plan và cleanup. Chạy full validation/build/verifiers/browser QA nếu khả dụng; sau Phase 4A dừng trước review text/moderation/recommendation.

### 15.39 Phase 4B review schema và domain

- Tạo `flight_plan_template_reviews` gồm `id`, unique `ratingId`, `body`, `createdAt`, `updatedAt`; FK rating `ON DELETE CASCADE`. Không duplicate user/template/version/score hoặc lưu confirmed flag.
- Review là optional extension 1:0..1 của Rating. Rating-only hợp lệ; empty body không tạo row. Review kế thừa score, reviewer và exact version từ Rating.
- Body dùng plain text `VARCHAR(1500)` utf8mb4, trim 1-1500, không HTML/Markdown/media. Migration forward-only không backfill và không chạm rating/provenance.

### 15.40 Phase 4B command, lifecycle và API

- Mở rộng PUT rating bằng optional `reviewBody: string | null`: omitted giữ Review hiện tại; non-empty upsert; null/trim-empty xóa Review. Rating + Review thay đổi atomically dưới template/rating transaction lock.
- `DELETE /flight-plan-templates/:id/review` chỉ xóa Review của Rating current principal, idempotent và không phụ thuộc lifecycle. DELETE rating tiếp tục own-resource semantics và cascade Review.
- `GET /flight-plan-templates/:id/reviews?page&pageSize&sort=NEWEST|OLDEST` chỉ cho Template `PUBLISHED`; page mặc định 1/10, max 50, sort whitelist và tie-break `created_at/id` deterministic.
- Detail thêm `myReview`; mutation response trả rating context + myReview + reviewCount. Không tạo duplicate review eligibility vì dùng canonical rating eligibility.

### 15.41 Phase 4B public query, metrics và privacy

- Review page query join Rating, User public presentation và Template Version trong cùng SQL. `hasConfirmedUsage` derive bằng correlated `EXISTS` trên Flight Plan provenance + active confirmed Flight Log cho exact reviewer/template/version; không load plan/log rows.
- Public item chỉ expose Review ID/body/score/displayName/versionNumber/confirmed boolean/timestamps. User/rating/template-version IDs và operational evidence không ra payload.
- `reviewCount` dùng independent correlated count trong Template read model. Không join Review vào save/use/confirmed/rating/media aggregates; fixture Cartesian bắt buộc giữ count độc lập.
- Public review list không có `isMine`; current-user review lấy từ auth-sensitive detail để giữ cache công khai và account isolation.

### 15.42 Phase 4B frontend và cache

- Detail compose single Rating/Review editor từ panel Phase 4A: semantic radiogroup, eligible version selector, optional textarea/counter, preserved draft, submit lock và field/form errors. Xóa Review và Xóa Rating có dialog/copy riêng.
- Review section có query riêng theo template/page/sort, skeleton card, empty/error/retry, shared pagination và card displayName/score/version/date/edited/neutral confirmed badge. Plain text dùng whitespace preservation và React escaping.
- Rating+Review create invalidates rating-bearing lists, detail và Review list. Review-only delete/update invalidates Review list/detail, không broad invalidate Discovery. Rating delete invalidates cả aggregate/list. Flight Log quality mutation invalidates review lists để badge derive lại.

### 15.43 Phase 4B testing và review gate

- Migration/API tests phủ FK/unique/cascade, rating-only, combined transaction, body validation, owner/unused/status/version/IDOR, delete semantics, pagination/sort, reviewer fallback/privacy, exact-version confirmed badge, count/Cartesian/query bound và V1/V2.
- Web tests phủ editor add/edit/remove, rating delete, loading/empty/error/retry, long/newline/XSS, sort/page, account switch/cache, badge/copy, keyboard/screen-reader/responsive structure.
- Runtime verifier creator + two consumers chứng minh use V1, rating+Review, confirmed transition, second rating-only rồi add Review, delete Review giữ rating, delete rating cascade, V2 provenance, lifecycle/privacy và cleanup. Full validation/build/verifiers/browser QA được ghi bằng chứng; sau Phase 4B dừng trước report/moderation/recommendation.

### 15.44 Phase 4C report schema và policy

- Tạo `flight_plan_template_reports` có `target_type`/`target_id` snapshot và nullable FK `template_id`/`review_id`; application service bắt buộc đúng một target khi insert. FK `SET NULL` giữ lịch sử nếu Review bị user xóa; MySQL không cho cột `SET NULL` đồng thời tham gia CHECK. Report lưu reporter, canonical reason, details, status `OPEN|RESOLVED|DISMISSED`, reported version/update context, resolver/action/reason/note/timestamps. Không chấp nhận target ID từ body hoặc loose relationship lúc tạo.
- Generated `open_reporter_user_id` chỉ có giá trị khi status `OPEN`; unique `(open_reporter_user_id, template_id)` và `(open_reporter_user_id, review_id)` chống race nhưng cho phép report lại sau khi report cũ đóng. Index queue theo status/time/target; details không index.
- Review thêm `moderation_status VISIBLE|HIDDEN|REMOVED`, moderation metadata và revision. Template tái sử dụng `HIDDEN`, thêm moderation metadata/revision nullable; không thêm `REPORTED` hoặc Template `REMOVED`.

### 15.45 Phase 4C report API và abuse protection

- `POST /flight-plan-templates/:id/reports` và `POST /flight-plan-templates/:templateId/reviews/:reviewId/reports` lấy reporter từ principal, resolve relationship server-side và chỉ nhận reason/details strict.
- Template phải `PUBLISHED`, non-owner; Review phải `VISIBLE`, parent `PUBLISHED`, non-author. Report không yêu cầu Template usage/rating eligibility. Duplicate OPEN trả domain conflict/idempotent-safe response, target race không được 500.
- Reuse `SecurityRateLimitStore/Guard`, bổ sung action `TEMPLATE_REPORT` với config/env tập trung và key theo authenticated user, không dựa header client. Report mutation không invalidate public content vì không đổi visibility.

### 15.46 Phase 4C moderation service, audit và concurrency

- `FlightPlanTemplateModerationService` sở hữu queue/detail và explicit commands `dismissReport`, `hideTemplate`, `restoreTemplate`, `hideReview`, `restoreReview`, `removeReview`. Admin controller dùng RBAC server-side hiện hành; không tạo auth hoặc role mới.
- Commands khóa target/report trong transaction, kiểm `expectedUpdatedAt`/revision và ghi AuditLog bắt buộc cùng transaction. Hide/remove resolve toàn bộ OPEN reports của target với cùng action; dismiss chỉ đóng report được chọn/group hiện hành và không đổi content.
- Template hide chỉ `PUBLISHED -> HIDDEN`; restore chỉ `HIDDEN -> PUBLISHED` sau structural validation. Owner metadata/media/pending-version edit được phép khi HIDDEN nhưng publish/use/archive bị chặn. Existing plan/provenance không phụ thuộc current visibility.
- Review hide/restore/remove chỉ đổi moderation state. Rating luôn được giữ. HIDDEN author edit giữ HIDDEN; REMOVED chặn normal mutation. Explicit Admin restore REMOVED là recovery path có confirmation/audit.

### 15.47 Phase 4C read models, privacy và performance

- Public Review list/count dùng một canonical predicate `review.moderation_status = VISIBLE` và parent `PUBLISHED`; không join report table. Public Template vẫn chỉ `PUBLISHED`.
- Admin queue group theo target bằng bounded aggregate query, page/filter status-target-reason và deterministic `latestReportedAt DESC, target ID DESC`; detail tải target preview và individual reports mà không tải telemetry/analysis/private sessions.
- Public/owner payload không chứa report count, reporter, details, moderator/note/resolution. Owner/reviewer chỉ nhận moderation state và public-safe reason; Admin DTO allowlist reporter display/internal ID khi cần chống abuse, không email nếu không cần.

### 15.48 Phase 4C frontend và cache

- Template detail và Review card compose shared report dialog shell với target-specific reason options, RHF/Zod, submit lock, preserved values/error mapping, focus return và calm success copy.
- Admin route `/admin/flight-plan-template-moderation` dùng existing Admin shell/RBAC, queue responsive, URL filters/pagination, target detail/preview và explicit confirmation actions. Không tạo giant generic component hoặc duplicate navigation shell.
- Hide/restore Template invalidates Discovery/Mine/Saved/Used availability/Detail/Media/Admin scope. Review moderation invalidates Detail/Review lists/count/Admin scope nhưng không broad invalidate Flight Plan/Analysis. Logout clears `admin` and auth-sensitive Template caches.

### 15.49 Phase 4C migration, testing và review gate

- Migration forward-only backfill existing Reviews thành `VISIBLE`, không tạo report giả hoặc mutate Template status. Down chỉ được chạy khi report data đã được xử lý rõ; không cascade mất report history trong production workflow.
- API/security tests phủ report auth/validation/duplicate/rate limit/re-report/privacy, queue/group/filter, state machines, Admin/creator IDOR, mass assignment, races, audit rollback, metrics/data preservation và stale use.
- Web tests phủ report dialogs, Admin queue/detail/actions, owner/reviewer moderated states, cache/account isolation, error/pending/empty/responsive/a11y/XSS rendering. Runtime verifier dùng creator, ba consumers và Admin trên MySQL/Redis/MinIO, cleanup fixture có kiểm soát.
- Chạy migration/check, full format/lint/typecheck/tests/build/verifiers và browser QA khi khả dụng. Chỉ đánh dấu M25 khi acceptance criteria đạt; sau Phase 4C dừng trước recommendation/Phase 5.
