# SKYROUTE IMPLEMENTATION TASKS

> Checklist gồm phạm vi MVP được xác định trong `spec.md` và một milestone Giai đoạn 2 được phê duyệt riêng cho Flight Plan Template Core. Không bao gồm Community Sharing hoặc các hạng mục sau MVP khác.

## Quy ước

- `[P0]`: bắt buộc để luồng MVP hoạt động và đạt tiêu chí nghiệm thu.
- `[P1]`: bắt buộc để hoàn thiện MVP theo constitution, vận hành được hoặc đạt Definition of Done.
- `Depends on`: task/nhóm task phải hoàn thành trước khi bắt đầu phần nghiệp vụ phụ thuộc.
- Mỗi task chỉ hoàn thành khi validation, RBAC/ownership, UI states, test và tài liệu liên quan đã đạt.

## Dependency map

```text
M0 Repository foundation
  -> M1 Identity and access
    -> M2 Drone catalog, user drone and battery
      -> M3 Flight Plan domain
        -> M4 Waypoint editor and route calculations
          -> M5 Analysis platform
            -> M6 Restricted zones
            -> M7 Weather snapshots
            -> M8 Terrain (MVP limited)
              -> M9 Battery prediction
                -> M10 Safety engine and Risk Report
                  -> M11 Flight Log and prediction metrics

M1 + M2 + M6 + M10 -> M12 Admin and audit
M1 + M2 + M3 + M10 -> M13 Dashboard and navigation
M0-M13             -> M14 Hardening and observability
M0-M14             -> M15 MVP acceptance and release
```

`M6`, `M7` và `M8` có thể triển khai song song sau `M5`. `M9` phải chờ distance/time từ `M4` và weather normalization từ `M7`. `M10` chỉ tích hợp khi các nguồn finding bắt buộc đã có contract ổn định.

# M0 — Repository và nền tảng kỹ thuật

**Depends on:** Không có.

- [x] [P0] `M0.1` Khởi tạo workspace cho `apps/web` (Next.js) và `apps/api` (NestJS), cùng cấu hình package manager tại root.
- [x] [P0] `M0.2` Bật TypeScript strict, ESLint, Prettier, import aliases và cấu hình dùng chung.
- [x] [P0] `M0.3` Thiết lập Tailwind CSS, shadcn/ui, React Hook Form, Zod và TanStack Query cho web.
- [x] [P0] `M0.4` Thiết lập MySQL 8 + InnoDB, TypeORM, driver `mysql2` và migration nền.
- [x] [P0] `M0.5` Tạo Docker Compose cho MySQL 8, Redis và object storage local-compatible.
- [x] [P0] `M0.6` Tạo `.env.example`, cấu hình theo môi trường và validation biến môi trường; không chứa secret thật.
- [x] [P0] `M0.7` Chuẩn hóa API error response, structured logging và request correlation ID.
- [x] [P0] `M0.8` Tạo health check cho API, database và Redis.
- [x] [P0] `M0.9` Tạo test setup và CI chạy lint, type-check, test, build và migration check.
- [x] [P0] `M0.10` Viết README tối thiểu cho setup, run, test và build local.

**Hoàn thành khi:** workspace khởi động được theo một hướng dẫn thống nhất, migration chạy trên MySQL 8 và CI pass trên code nền.

# M1 — Authentication, User và RBAC

**Depends on:** `M0`.

- [x] [P0] `M1.1` Thiết kế schema `User`, `RefreshTokenSession`, role/status và unique constraint cho email.
- [x] [P0] `M1.2` Implement đăng ký, password hash, validation và lỗi chuẩn hóa.
- [x] [P0] `M1.3` Implement đăng nhập, access token ngắn hạn và refresh token rotation.
- [x] [P0] `M1.4` Implement logout/revoke session và revoke khi đổi mật khẩu.
- [x] [P0] `M1.5` Implement `GET /auth/me`, cập nhật hồ sơ và đổi mật khẩu.
- [x] [P0] `M1.6` Tạo auth guard, role guard và ownership policy foundation ở backend.
- [x] [P0] `M1.7` Tạo app shell, route protection và navigation theo role ở Next.js; không chỉ ẩn menu.
- [x] [P0] `M1.8` Tạo trang login, register và forgot/change password trong đúng phạm vi spec.
- [x] [P0] `M1.9` Hiển thị field error, account locked, token expired, loading và error states.
- [x] [P0] `M1.10` Áp dụng rate limit cho auth endpoint.
- [x] [P0] `M1.11` Viết unit/integration test cho auth, refresh, revoke, role guard và ownership policy.
- [x] [P0] `M1.12` Viết E2E User không truy cập route/API Admin.

**Hoàn thành khi:** User và Admin đăng nhập đúng, token thu hồi được và mọi quyền đều được kiểm tra server-side.

# M2 — Drone Model, User Drone và Battery

**Depends on:** `M1`.

- [x] [P0] `M2.1` Tạo schema `DroneModel`, `UserDrone`, `Battery`, version/status và archive fields.
- [x] [P0] `M2.2` Seed một số drone model có version phục vụ MVP/demo.
- [x] [P0] `M2.3` Implement API đọc drone model active.
- [x] [P0] `M2.4` Implement CRUD/archive User Drone có ownership check.
- [x] [P0] `M2.5` Hỗ trợ chọn model chuẩn hoặc cấu hình tùy chỉnh có nhãn dữ liệu do user khai báo.
- [x] [P0] `M2.6` Implement CRUD/archive Battery có ownership check.
- [x] [P0] `M2.7` Validate battery health 0-100, mặc định 100 nếu chưa khai báo và trả thông số pin hiệu dụng.
- [x] [P0] `M2.8` Chặn xóa cứng drone/pin đã được Flight Plan hoặc analysis tham chiếu.
- [x] [P0] `M2.9` Tạo `/drones` và luồng thêm/sửa/archive drone, pin.
- [x] [P0] `M2.10` Thêm loading, empty, error và archive states.
- [x] [P0] `M2.11` Test ownership, validation, custom specs và archive behavior.

**Hoàn thành khi:** User quản lý được drone/pin của mình và không đọc/sửa dữ liệu của user khác.

# M3 — Flight Plan domain và state machine

**Depends on:** `M2`.

- [x] [P0] `M3.1` Tạo schema `FlightPlan`, `Waypoint`, enum trạng thái và foreign keys.
- [x] [P0] `M3.2` Tạo unique constraint `(flightPlanId, order)` và MySQL `POINT NOT NULL SRID 4326` cho waypoint.
- [x] [P0] `M3.3` Implement state transition service đúng constitution.
- [x] [P0] `M3.4` Implement API list/detail/create/update/archive/clone plan có ownership check.
- [x] [P0] `M3.5` Implement `PUT /flight-plans/:id/waypoints` trong transaction.
- [x] [P0] `M3.6` Thêm `routeVersion` và optimistic concurrency với `expectedRouteVersion`.
- [x] [P0] `M3.7` Mọi thay đổi route hoặc input phân tích phải tăng version/làm analysis cũ outdated.
- [x] [P0] `M3.8` Validate Home Point, tối thiểu một waypoint, coordinate, altitude, speed, hover và order.
- [x] [P0] `M3.9` Chặn tốc độ vượt giới hạn model drone.
- [x] [P0] `M3.10` Tạo `/flight-plans`, filter MVP, clone và archive.
- [x] [P0] `M3.11` Tạo wizard `/flight-plans/new`: drone → battery/time → map.
- [x] [P0] `M3.12` Test state machine, ownership, constraints, concurrency và outdated behavior.

**Hoàn thành khi:** CRUD plan ổn định, routeVersion chính xác và backend không cho chuyển trạng thái sai.

# M4 — Waypoint Editor, route geometry, distance và time

**Depends on:** `M3`.

- [x] [P0] `M4.1` Tích hợp MapLibre GL và bản đồ nền hợp lệ.
- [x] [P0] `M4.2` Hiển thị Home Point, waypoint, route line và thứ tự.
- [x] [P0] `M4.3` Hỗ trợ thêm, kéo, sửa, xóa, reorder và đồng bộ focus với waypoint panel.
- [x] [P0] `M4.4` Tạo inline form cho altitude, speed và hover với validation.
- [x] [P0] `M4.5` Hiển thị unsaved, saving, save error và outdated states.
- [x] [P0] `M4.6` Tạo layout desktop/tablet gồm sidebar, top bar, map, waypoint panel và analysis drawer không che nội dung chính.
- [x] [P0] `M4.7` Giữ state khi đóng/mở drawer hoặc đổi tab; hỗ trợ keyboard focus và status không phụ thuộc màu.
- [x] [P0] `M4.8` Tạo service sinh MySQL `LINESTRING SRID 4326` từ waypoint có thứ tự.
- [x] [P0] `M4.9` Tính distance từng segment bằng MySQL `ST_Distance(..., 'metre')` hoặc geodesic đã kiểm thử.
- [x] [P0] `M4.10` Xác định return-to-home rule MVP và tính travel, hover, reserve/return time.
- [x] [P0] `M4.11` Trả timeline từng waypoint/segment và cập nhật KPI khi route/speed đổi.
- [x] [P0] `M4.12` Xử lý speed bằng 0, coordinate lỗi, route tự cắt bất thường và route vượt giới hạn.
- [x] [P0] `M4.13` Unit test calculation, integration test MySQL 8 Spatial/SRID/axis order và E2E thêm/sửa/xóa/reorder/lưu waypoint.

**Hoàn thành khi:** tiêu chí nghiệm thu Tạo route, Tính toán và UI Flight Planner đạt.

# M5 — Analysis platform và progress

**Depends on:** `M4`.

- [ ] [P0] `M5.1` Tạo schema `FlightAnalysis`, `AnalysisSegment`, `RiskFinding` và provider metadata.
- [ ] [P0] `M5.2` Tạo immutable input snapshot với `inputHash`, `routeVersion`, `ruleVersion` và timestamps.
- [ ] [P0] `M5.3` Thiết lập Redis + BullMQ analysis queue và worker.
- [ ] [P0] `M5.4` Implement `POST /flight-plans/:id/analyses` có auth, ownership và input validation trước enqueue.
- [ ] [P0] `M5.5` Tạo idempotency key chống enqueue/running trùng.
- [ ] [P0] `M5.6` Implement trạng thái QUEUED/RUNNING/COMPLETED/FAILED và progress stages.
- [x] [P0] `M5.7` Implement SSE endpoint; frontend fallback polling.
- [x] [P0] `M5.8` Khi job lỗi, giữ report cũ, đưa plan về trạng thái hợp lệ và hiển thị retry rõ ràng.
- [x] [P0] `M5.9` Integration test snapshot immutability, queue lifecycle, idempotency và duplicate job.

**Hoàn thành khi:** User có thể Analyze, theo dõi tiến độ và nhận kết quả hoặc lỗi truy vết được.

# M6 — Restricted Zones

**Depends on:** `M5`.

- [x] [P0] `M6.1` Tạo schema MySQL `RestrictedZone` với `MULTIPOLYGON NOT NULL SRID 4326`, spatial index, type, severity, validity, source, version và status.
- [x] [P0] `M6.2` Seed/import vùng mẫu hợp lệ cho MVP/demo.
- [x] [P0] `M6.3` Query zone active theo `scheduledAt`.
- [x] [P0] `M6.4` Implement `ST_Intersects` và nearest distance bằng `ST_Distance`.
- [x] [P0] `M6.5` Map absolute prohibition thành blocker và warning zone thành finding có recommendation.
- [x] [P0] `M6.6` Lưu vị trí/segment giao cắt, source và freshness metadata.
- [x] [P0] `M6.7` Hiển thị polygon/layer, pattern, legend và detail popup; không dùng màu là tín hiệu duy nhất.
- [x] [P0] `M6.8` Test invalid geometry, expired zone, intersection và distance threshold.

**Hoàn thành khi:** route giao polygon tạo Blocked/Warning đúng rule, có vị trí và nguồn.

# M7 — Weather Snapshot

**Depends on:** `M5`, `M2`.

- [x] [P0] `M7.1` Định nghĩa weather provider interface và normalized DTO.
- [x] [P0] `M7.2` Implement một weather provider cho MVP.
- [x] [P0] `M7.3` Lấy snapshot tại Home Point và representative route points.
- [x] [P0] `M7.4` Cache theo location/time/provider trong Redis.
- [x] [P0] `M7.5` Lưu forecastAt, fetchedAt, expiresAt, source và provider quality metadata.
- [x] [P0] `M7.6` So sánh gió/gust với giới hạn model; xử lý mưa, nhiệt độ, visibility và thiếu dữ liệu.
- [x] [P0] `M7.7` Áp dụng timeout/retry giới hạn và partial result; dữ liệu stale không được coi là hiện hành.
- [x] [P0] `M7.8` Hạ confidence cho dự báo xa hoặc coverage thấp.
- [x] [P0] `M7.9` Tạo weather cards, wind direction, freshness badge và refresh action.
- [x] [P0] `M7.10` Test cache, stale data, timeout, missing data và wind blocker.

**Hoàn thành khi:** report hiển thị nguồn/thời điểm và xử lý provider thiếu dữ liệu mà không kết luận sai.

# M8 — Terrain ở mức MVP giới hạn

**Depends on:** `M5`. Có thể thực hiện song song với `M6` và `M7`.

- [x] [P1] `M8.1` Định nghĩa elevation provider interface.
- [x] [P1] `M8.2` Sample elevation tại waypoint và một số điểm giữa segment; không triển khai terrain profile nâng cao.
- [x] [P1] `M8.3` Tính estimated ground clearance theo quy ước altitude của MVP.
- [x] [P1] `M8.4` Tạo warning cho clearance thấp, thay đổi địa hình lớn hoặc coverage thấp.
- [x] [P1] `M8.5` Hiển thị profile cơ bản, đoạn thiếu dữ liệu dạng nét đứt và disclaimer về chướng ngại vật.
- [x] [P1] `M8.6` Test provider unavailable và low-resolution data.

**Hoàn thành khi:** terrain chỉ cung cấp ước tính có confidence/disclaimer, không mang tính năng nâng cao của Giai đoạn 2 vào MVP.

# M9 — Battery Prediction

**Depends on:** `M2`, `M4`, `M7`; tích hợp qua analysis platform `M5`.

- [x] [P0] `M9.1` Định nghĩa battery formula version và factor config.
- [x] [P0] `M9.2` Tính usable capacity từ battery health và base consumption từ nominal flight time.
- [x] [P0] `M9.3` Áp dụng wind, temperature, payload và climb factors ở mức MVP.
- [x] [P0] `M9.4` Tính lower/expected/upper consumption.
- [x] [P0] `M9.5` Tính remaining battery tại từng waypoint và khi quay về.
- [x] [P0] `M9.6` Áp dụng reserve mặc định 20-25% và validate phạm vi cấu hình.
- [x] [P0] `M9.7` Tạo blocker nếu upper consumption vượt khả năng pin hoặc return reserve không đạt.
- [x] [P0] `M9.8` Trả factor breakdown và confidence; không mô tả kết quả là bảo đảm an toàn.
- [x] [P0] `M9.9` Tạo Battery Timeline và tooltip giải thích.
- [x] [P0] `M9.10` Unit test normal, low health, strong wind, missing weather và insufficient battery.

**Hoàn thành khi:** report có pin tại từng waypoint, pin khi về, khoảng dự đoán, reserve và confidence.

# M10 — Safety Rule Engine và Risk Report

**Depends on:** `M5`, `M6`, `M7`, `M8`, `M9`.

- [x] [P0] `M10.1` Tạo schema/version cho Safety Rule và seed rule MVP.
- [x] [P0] `M10.2` Implement hard-rule evaluation trước scoring.
- [x] [P0] `M10.3` Implement scoring 0-100 cho non-blocking factors và confidence độc lập với score.
- [x] [P0] `M10.4` Chuẩn hóa finding code, severity, blocker, message, recommendation, source và vị trí.
- [x] [P0] `M10.5` Bảo đảm mọi blocker/điểm trừ có reason code và dữ liệu nguồn.
- [x] [P0] `M10.6` Tạo safety status `BLOCKED`, `WARNING`, `READY_CANDIDATE` mà không để score che blocker.
- [x] [P0] `M10.7` Implement action chuyển plan sang READY chỉ khi analysis mới nhất, dữ liệu còn hiệu lực và không blocker.
- [x] [P0] `M10.8` Tạo `/flight-plans/[id]/report` với Safety Status Header, findings, confidence, freshness và disclaimer.
- [x] [P0] `M10.9` Tạo CTA sửa kế hoạch focus tới waypoint/segment liên quan và print-friendly report cơ bản.
- [x] [P0] `M10.10` Unit test blocker precedence, penalties, missing data, confidence và rule version.
- [x] [P0] `M10.11` E2E blocked plan không thể READY và report outdated không được dùng để READY.

**Hoàn thành khi:** mọi blocker/điểm trừ có giải thích, report truy vết được và trạng thái READY tuân thủ constitution.

# M11 — Flight Log và Prediction Metrics

**Depends on:** `M10`; CSV import còn phụ thuộc BullMQ từ `M5`.

- [x] [P1] `M11.1` Tạo schema `FlightLog`, `PredictionMetric` và quality status.
- [x] [P1] `M11.2` Implement nhập log thủ công liên kết với Flight Plan thuộc sở hữu user.
- [x] [P1] `M11.3` Định nghĩa CSV template/schema version và S3-compatible storage abstraction cho file gốc.
- [x] [P1] `M11.4` Implement upload có giới hạn kích thước và quyền sở hữu.
- [x] [P1] `M11.5` Validate MIME, header, timestamp, numeric ranges và row limit.
- [x] [P1] `M11.6` Enqueue parse/normalize CSV job và lưu validation summary.
- [x] [P1] `M11.7` Tính actual distance/time/battery summary và predicted vs actual.
- [x] [P1] `M11.8` Tính absolute/percentage error và cho phép đánh dấu INVALID/INCOMPLETE/CONFIRMED.
- [x] [P1] `M11.9` Không dùng log bất thường để tự động hiệu chỉnh model.
- [x] [P1] `M11.10` Tạo `/flight-logs` và detail predicted vs actual.
- [x] [P1] `M11.11` Test CSV sai format, thiếu timestamp, GPS bất thường, ownership và quality status.

**Hoàn thành khi:** nhập được log mẫu và tính được sai số predicted vs actual theo tiêu chí nghiệm thu.

# M12 — Admin và Audit

**Depends on:** `M1`, `M2`, `M6`, `M10`.

- [x] [P1] `M12.1` Tạo schema `AuditLog` và cơ chế ghi actor, action, entity, before/after, timestamp, request ID.
- [x] [P1] `M12.2` Tạo Admin shell/navigation chỉ cho Admin.
- [x] [P1] `M12.3` Implement quản lý user status active/locked/archived.
- [x] [P1] `M12.4` Implement drone model CRUD theo version/archive.
- [x] [P1] `M12.5` Implement restricted zone table, map editor/import, geometry validation và preview.
- [x] [P1] `M12.6` Implement safety rule draft, preview diff, publish version và archive.
- [x] [P1] `M12.7` Bảo đảm rule mới chỉ áp dụng cho analysis mới và không sửa lịch sử report.
- [x] [P1] `M12.8` Ghi audit tự động cho mọi admin action nhạy cảm.
- [x] [P1] `M12.9` Tạo audit list/filter/detail before-after và provider status cơ bản.
- [x] [P1] `M12.10` Test Admin permission, versioning, archive và audit completeness.

**Hoàn thành khi:** Admin quản lý đủ user/model/zone/rule, mọi mutation nhạy cảm có audit và User không truy cập được.

# M13 — Dashboard và điều hướng nghiệp vụ

**Depends on:** `M1`, `M2`, `M3`, `M10`.

- [x] [P0] `M13.1` Tạo dashboard với recent plans, drones, quick actions và stale/outdated alerts.
- [x] [P0] `M13.2` Hoàn thiện navigation theo role và trạng thái đăng nhập.
- [x] [P0] `M13.3` Tạo 403, 404 và generic error pages.
- [x] [P1] `M13.4` Tạo landing page nêu đúng giá trị và giới hạn trách nhiệm.
- [x] [P1] `M13.5` Tạo skeleton đúng layout, tránh layout shift và responsive table/card mode.

**Hoàn thành khi:** User đi được xuyên suốt luồng nghiệp vụ chính và luôn nhận đúng trạng thái quyền/lỗi.

# M14 — Security, reliability, accessibility và observability

**Depends on:** Các module liên quan từ `M0-M13`; các kiểm tra phải được áp dụng dần trong từng task, nhóm này là vòng rà soát cuối.

- [x] [P0] `M14.1` Kiểm tra không có secret/token trong client bundle hoặc logs; cấu hình CORS/cookie/CSRF và security headers.
- [x] [P0] `M14.2` Kiểm tra rate limit cho auth, analysis, upload; mass assignment allowlist và ownership trên mọi private resource.
- [x] [P1] `M14.3` Tạo quarantine/malware scanning flow phù hợp cho CSV upload.
- [x] [P1] `M14.4` Viết security test cho IDOR, privilege escalation và token reuse.
- [x] [P1] `M14.5` Thêm index ownerId/status/scheduledAt và MySQL spatial index; benchmark spatial query với dữ liệu mẫu.
- [x] [P1] `M14.6` Cấu hình provider timeout/retry và BullMQ retry/backoff/dead-letter; xác minh job idempotent.
- [x] [P1] `M14.7` Lazy-load MapLibre/chart, pagination/filter server-side cho list lớn.
- [x] [P0] `M14.8` Kiểm tra form labels/errors, keyboard focus, tab order, touch target và status không phụ thuộc màu.
- [x] [P0] `M14.9` Kiểm tra Flight Planner trên desktop/tablet; mobile hỗ trợ xem report và chỉnh sửa cơ bản.
- [x] [P1] `M14.10` Hoàn thiện request/job correlation, metrics API/provider/job/queue/cache và error tracking.
- [x] [P1] `M14.11` Tạo health/readiness, alert cơ bản và runbook cho provider outage, failed job, migration failure.

**Hoàn thành khi:** các yêu cầu phi chức năng và Definition of Done trong constitution được đáp ứng cho toàn bộ MVP.

# M15 — Test, nghiệm thu, tài liệu và release MVP

**Depends on:** `M0-M14`.

- [ ] [P0] `M15.1` Chạy đủ unit test state machine, distance/time, battery, safety rules và confidence.
- [ ] [P0] `M15.2` Chạy integration test MySQL 8 Spatial, TypeORM migration/constraints/transaction, queue, provider fallback, RBAC và ownership.
- [ ] [P0] `M15.3` E2E đăng nhập → tạo drone/pin → tạo plan → waypoint → analyze → report.
- [ ] [P0] `M15.4` E2E route update → report outdated; restricted zone blocker; missing weather; insufficient battery.
- [ ] [P1] `M15.5` E2E flight log import → prediction metrics và Admin/audit.
- [ ] [P0] `M15.6` Đối chiếu toàn bộ tiêu chí nghiệm thu MVP tại `spec.md` mục 11.
- [ ] [P0] `M15.7` Chạy lint, type-check, tests, production build và migration check; không còn lỗi P0 hoặc lỗ hổng quyền đã biết.
- [ ] [P0] `M15.8` Hoàn thiện README, environment variables, migration/seed và OpenAPI.
- [ ] [P1] `M15.9` Viết provider fallback, admin, deployment và rollback guide.
- [ ] [P0] `M15.10` Kiểm tra disclaimer tại landing/report, tạo release checklist và tag MVP.

**Hoàn thành khi:** toàn bộ tiêu chí nghiệm thu MVP đạt, E2E chính pass và tài liệu đủ để chạy/deploy/rollback.

# M16 — Flight Plan Template Core (Giai đoạn 2 được phê duyệt)

**Depends on:** `M1`, `M2`, `M3`, `M4`. M15 không phải dependency kỹ thuật của milestone này theo phê duyệt change management.
**Ngoài phạm vi:** marketplace, favorite, like/rating/review/comment, trending/ranking, social profile, moderation UI và version-history UI nâng cao. Phase 1B public discovery chỉ đọc đối với template được owner chủ động publish.

- [x] [P0] `M16.1` Audit Flight Plan/Waypoint, wizard, ownership, validation, query key và UI primitive hiện có; cập nhật `spec.md`, `plan.md`, `tasks.md` trước khi code.
- [x] [P0] `M16.2` Tạo migration forward-only cho `flight_plan_templates`, `flight_plan_template_waypoints` và provenance nullable `flight_plans.source_template_id`, gồm index/FK/unique/check/down an toàn.
- [x] [P0] `M16.3` Implement entity, DTO và response contract cho create/list/detail/update metadata/soft delete/use template; route snapshot bất biến và không chứa device/provider/analysis output.
- [x] [P0] `M16.4` Implement service/controller/module với authentication, ownership masking, transaction, source route completeness và tái sử dụng Flight Plan dependency/speed/waypoint validation.
- [x] [P0] `M16.5` Bổ sung API tests cho DTO, snapshot immutability, ownership, metadata-only update, soft delete, device lifecycle/mismatch, speed limit, rollback và provenance; bổ sung migration verifier.
- [x] [P0] `M16.6` Tạo typed API/query keys và routes `/flight-plan-templates`, `/flight-plan-templates/[id]`, `/flight-plan-templates/[id]/use` với list/detail/read-only route preview và đầy đủ loading/empty/error/retry states.
- [x] [P0] `M16.7` Thêm action/dialog lưu Flight Plan thành template; form sửa metadata và xác nhận xóa có validation, submit lock và cache invalidation.
- [x] [P0] `M16.8` Tái sử dụng Flight Plan Wizard cho use-template: prefill route/name/reserve, yêu cầu drone/pin/time hiện hành, submit đúng một lần và điều hướng đến DRAFT mới.
- [x] [P0] `M16.9` Bổ sung frontend tests cho navigation, list/search/page, create/detail/update/delete, read-only preview, wizard prefill/use, errors, accessibility cơ bản và cache invalidation.
- [x] [P0] `M16.10` Chạy migration check, format, lint, type-check, focused/full tests, verifier, production build và manual browser QA nếu khả dụng; đối chiếu toàn bộ acceptance criteria tại `spec.md` mục 4.13.
- [x] [P0] `M16.11` Phê duyệt và cập nhật change gate Phase 1B trong constitution/spec/plan/tasks và tài liệu Template Core trước khi code.
- [x] [P0] `M16.12` Tạo migration forward-only cho lifecycle, immutable template versions/version waypoints và `source_template_version_id`; backfill template hiện có thành DRAFT version 1, không tự publish.
- [x] [P0] `M16.13` Implement entity/DTO/policy lifecycle `DRAFT/PUBLISHED/HIDDEN/ARCHIVED`, public response privacy và transition publish/unpublish/archive owner-only.
- [x] [P0] `M16.14` Implement public discovery, mine list, permission-aware detail/use và provenance template/version; ngăn IDOR và mutation chéo owner.
- [x] [P0] `M16.15` Bổ sung backend/migration tests cho backfill, immutable version, lifecycle matrix, public DTO privacy, cross-user access/use và transaction rollback.
- [x] [P0] `M16.16` Implement frontend tab “Khám phá”/“Mẫu của tôi”, public/private query keys, status badges, owner actions, privacy confirmation, public detail/disclaimer và auth cache isolation.
- [x] [P0] `M16.17` Bổ sung frontend tests cho discovery/mine states, lifecycle actions, permission rendering, public DTO privacy, use flow và cache invalidation.
- [x] [P0] `M16.18` Chạy migration/runtime E2E hai tài khoản, full validation/build/verifier và cập nhật inventory; chỉ hoàn tất Phase 1B khi toàn bộ acceptance criteria pass.

**Hoàn thành khi:** Phase 1A vẫn hoạt động; owner quản lý/publish được template, non-owner chỉ discover/detail/use `PUBLISHED`, version snapshot và provenance bất biến, DTO công khai không rò dữ liệu riêng, mọi IDOR bị chặn và toàn bộ validation bắt buộc pass.

# M17 — Flight Plan Template Advanced Discovery (Giai đoạn 2 Phase 2A)

**Depends on:** `M16`; M15 không phải dependency kỹ thuật theo phê duyệt change management.
**Ngoài phạm vi:** Save/Unsave, Personal Library, `MOST_SAVED` khi chưa có persistence, rating/review/comment, recommendation/trending, media/gallery, verified flight, social profile/feed và map viewport search.

- [x] [P0] `M17.1` Audit Phase 1B, route calculation, geocoding, MapLibre/query helpers, schema/index và baseline; cập nhật constitution/spec/plan/tasks/core/inventory trước code.
- [x] [P0] `M17.2` Tạo migration forward-only cho category, nullable location metadata và immutable route summary; backfill deterministic không gọi external provider, giữ lifecycle/current version/provenance.
- [x] [P0] `M17.3` Implement canonical route summary và reverse-geocoding best-effort khi create/publish; lỗi provider không chặn lifecycle.
- [x] [P0] `M17.4` Mở rộng DTO/query public cho search title/location, category, distance/duration ranges, `NEWEST|MOST_USED`, stable pagination và summary map payload; không N+1/overfetch.
- [x] [P0] `M17.5` Bổ sung API/migration tests cho validation, filter intersection, public-only/privacy, usage aggregate, deterministic pagination/sort, location fallback và Phase 1B regression.
- [x] [P0] `M17.6` Implement URL-state/query keys, debounce/cancel stale request, toolbar/filter/chips/result states/pagination và owner category metadata controls.
- [x] [P0] `M17.7` Implement lazy MapLibre discovery map supplemental với centroid marker, card-marker selection, stable lifecycle và không viewport request.
- [x] [P0] `M17.8` Bổ sung frontend tests cho URL serialization, debounce, filter/sort/page reset, previous data, card/map sync, privacy, responsive/accessibility và Phase 1B use/detail regressions.
- [ ] [P0] `M17.9` Chạy migration/runtime cross-user/network QA, full validation/build/verifiers và cập nhật bằng chứng; dừng trước Phase 2B.

**Hoàn thành khi:** discovery search/filter/sort chạy trên dữ liệu thật, map/card đồng bộ, URL share/reload được, request bounded, chỉ PUBLISHED được expose, Phase 1B không regression và toàn bộ validation bắt buộc pass.

# M18 — Flight Plan Template Personal Library (Giai đoạn 2 Phase 2B)

**Depends on:** `M16`; tái sử dụng contract Discovery `M17.1-M17.8`. Browser QA còn mở ở `M17.9` không phải dependency kỹ thuật cho persistence/library/version lifecycle đã được phê duyệt.
**Ngoài phạm vi:** rating/review/comment, media/gallery, verified flight, creator follow, recommendation/feed, social notification, marketplace moderation, public version history và Phase 2C/Phase 3.

- [x] [P0] `M18.1` Audit Phase 1B/2A, provenance, query/cache/UI primitives và baseline; cập nhật constitution/spec/plan/tasks/core/inventory/README trước code.
- [x] [P0] `M18.2` Tạo migration forward-only cho `saved_flight_plan_templates`, `pending_version_id` composite FK và usage index; schema verifier/down order an toàn, không backfill dữ liệu giả.
- [x] [P0] `M18.3` Implement idempotent Save/Unsave, saved list, save count/current-user flags và `MOST_SAVED` bằng query thật, visibility/ownership/concurrency đầy đủ.
- [x] [P0] `M18.4` Implement Used library derive từ Flight Plan provenance, group/pagination/order deterministic và historical privacy cho template unavailable.
- [x] [P0] `M18.5` Implement owner-only create/list/preview/discard pending version từ Flight Plan nguồn với one-pending policy, immutable snapshot và race protection.
- [x] [P0] `M18.6` Implement publish pending version atomically, location refresh best-effort, giữ V1/provenance cũ và use mới khóa V2.
- [x] [P0] `M18.7` Bổ sung backend/migration tests cho save race/visibility, saved/used isolation, version lifecycle/concurrency, unpublish/archive và provenance V1/V2.
- [x] [P0] `M18.8` Implement semantic URL tabs Discover/Mine/Saved/Used, typed API/query keys, Save button, list states/pagination và account-safe cache invalidation.
- [x] [P0] `M18.9` Implement owner version management UI với source-plan chooser, current/pending/history preview, discard và publish privacy confirmation.
- [x] [P0] `M18.10` Bổ sung frontend tests cho tabs/URL/keyboard, save/used/mine/version/cache, unavailable privacy, responsive/a11y và Phase 1B/2A/wizard regressions.
- [x] [P0] `M18.11` Chạy migration/runtime E2E hai tài khoản, full validation/build/verifiers/browser QA nếu khả dụng, cập nhật evidence và dừng trước Phase 2C.

**Hoàn thành khi:** Save persistence unique/idempotent và count/flags thật; Saved/Used đúng source và privacy; metadata không tạo version; pending V2 private cho đến publish; V1/provenance cũ bất biến, use mới trỏ V2; không N+1/request storm/cache leak; migration, security, tests, build và QA đạt gate.

# M19 — Flight Plan Template Metrics & UX Hardening (Giai đoạn 2 Phase 2C)

**Depends on:** `M16`, `M17.1-M17.8`, `M18`. M17.9 browser evidence còn mở không chặn hardening đã được phê duyệt.
**Ngoài phạm vi:** rating/review/comment, media/gallery, verified flight, creator profile/follow, notification, moderation, recommendation/trending/nearby/AI ranking và Phase 3.

- [x] [P0] `M19.1` Audit source/docs/baseline, lập responsibility map và khóa `saveCount`/`useCount`, archive/version/provenance semantics trước code.
- [x] [P0] `M19.2` Chuẩn hóa backend DTO/query metric thành `useCount`, giữ aggregate source duy nhất, deterministic sort/pagination và summary/detail/privacy consistency.
- [x] [P0] `M19.3` Chuẩn hóa card/detail metrics, loading/background-fetch, distinct empty/filter-empty/error/retry, action-disabled explanation và copy tiếng Việt.
- [x] [P0] `M19.4` Tập trung query keys/invalidation matrix, loại broad invalidation, chứng minh account cache isolation và không stale current-user flags.
- [x] [P0] `M19.5` Harden page/tab/search URL boundaries, last-page recovery, responsive/keyboard/dialog/accessibility và giữ MapLibre lifecycle/request bounded.
- [x] [P0] `M19.6` Bổ sung API/Web tests cho metric consistency, duplicate Save/Unsave, use semantics, states, cache/account switch, pagination, version/provenance và Phase 1B-2B regressions.
- [x] [P0] `M19.7` Tạo runtime verifier creator + hai consumer cho DB counts/flags/Save/Use/V1-V2/unpublish, request/query evidence và cleanup không để fixture.
- [x] [P0] `M19.8` Chạy full format/lint/typecheck/tests/build/migration/verifiers/browser QA nếu khả dụng, cập nhật evidence và dừng trước Phase 3.

**Hoàn thành khi:** DB metrics đúng qua API/cache/card/detail và cross-user; cancel wizard không tăng use, persisted plan tăng đúng một lần; account switch không leak; states/pagination/map/responsive/a11y đạt gate; không N+1/request storm; full validation pass hoặc baseline failure ngoài M19 được ghi rõ.

# M20 — Template Points of Interest / Điểm nổi bật (Giai đoạn 2 Phase 3A)

**Depends on:** `M16`, `M18`, `M19`; M15 và browser evidence còn mở không chặn domain/version work đã được change management phê duyệt.
**Ngoài phạm vi:** media/upload/gallery/video, verified flight, rating/review/comment, global place catalog, POI discovery filter/search/ranking, recommendation và social/community.

- [ ] [P0] `M20.1` Audit source/docs/baseline; khóa POI source of truth, taxonomy, hover/use-template/safety semantics và cập nhật canonical docs trước code.
- [ ] [P0] `M20.2` Tạo migration forward-only nullable POI columns/check constraints và cập nhật entity/schema verifier, không fake backfill hoặc đổi geometry/provenance.
- [ ] [P0] `M20.3` Mở rộng nested waypoint POI DTO, `poiCount` summary/detail/version và query aggregate không N+1.
- [ ] [P0] `M20.4` Implement owner-only update/clear POI trên pending version với strict validation, template/version/waypoint guards và published immutability.
- [ ] [P0] `M20.5` Implement public detail/card presentation, pending-version POI editor, map/list selection, publish privacy copy và scoped cache invalidation.
- [ ] [P0] `M20.6` Bổ sung migration/API/Web tests cho CRUD, validation, IDOR, immutability, privacy/XSS, map/cache, metrics và wizard/use-template regressions.
- [ ] [P0] `M20.7` Chạy runtime cross-user V1→V2 verifier, migration/check, full validation/build/verifiers/browser QA nếu khả dụng và cập nhật evidence.
- [ ] [P0] `M20.8` Đối chiếu acceptance criteria, cập nhật inventory/core docs, đánh dấu duy nhất M20 đạt gate và dừng trước Phase 3B.

**Hoàn thành khi:** pending waypoint POI optional được owner quản lý an toàn; published versions bất biến; public current version hiển thị đúng metadata/count; V1/V2 provenance, metrics, route và safety behavior không regression; migration/tests/build/QA đạt gate hoặc limitation môi trường được ghi rõ.

# M21 — Template Media / Cover / Gallery (Giai đoạn 2 Phase 3B)

**Depends on:** source implementation của `M16`, `M18`, `M19`, `M20`; M15/browser evidence còn mở không chặn media presentation work đã được change management phê duyệt.
**Ngoài phạm vi:** video/streaming, POI-specific media (defer 3B.1), verified flight, rating/review/comment/like, recommendation và social/community.

- [x] [P0] `M21.1` Audit docs/source/storage/upload/scanner/baseline; khóa media ownership, limits, variants, privacy, POI decision và cập nhật canonical docs trước code.
- [x] [P0] `M21.2` Tạo migration/entity media + composite Cover FK forward-only, preserve Template/version/POI/library/provenance và schema verifier.
- [x] [P0] `M21.3` Implement image decode/re-encode sanitized variants, MIME/extension/pixel validation, EXIF stripping và centralized config.
- [x] [P0] `M21.4` Implement private S3 media adapter, server-generated keys, short-lived signed delivery và cleanup failure paths.
- [x] [P0] `M21.5` Implement owner upload/edit/reorder/set Cover/remove API, gallery limit/concurrency, lifecycle/privacy và public-safe summary/detail DTO.
- [x] [P0] `M21.6` Implement owner Gallery manager, shared uploader, Cover cards, public Gallery/lightbox, responsive/a11y và scoped cache invalidation.
- [x] [P0] `M21.7` Bổ sung processor/storage/migration/API/Web/security/regression tests cho formats, spoofing, EXIF, IDOR, Cover/order/privacy/counters/version/POI.
- [x] [P0] `M21.8` Chạy runtime owner/viewer + MySQL/MinIO, migration/check, full validation/build/verifiers/browser QA nếu khả dụng và cleanup fixture.
- [x] [P0] `M21.9` Đối chiếu acceptance criteria, cập nhật evidence/inventory/core docs, đánh dấu duy nhất M21 đạt gate và dừng trước Phase 3C.

**Hoàn thành khi:** Gallery/Cover optional hoạt động end-to-end bằng sanitized private objects và signed delivery; ownership/privacy/lifecycle/cleanup đạt gate; public payload/accessibility/performance đúng contract; metrics/version/POI/provenance/safety không regression; không triển khai video/verified/social.

# M22 — Confirmed Flight Usage (Giai đoạn 2 Phase 3C)

**Depends on:** source implementation của `M16-M21` và Flight Log `M11`; M15/browser evidence còn mở không chặn derived integration đã được change management phê duyệt.
**Ngoài phạm vi:** manual mark-flown/verified, certification/safety score, route-log geometry proof, rating/review/comment, review eligibility UI, creator badge, notification, moderation, recommendation và Phase 4/5.

- [x] [P0] `M22.1` Audit Flight Log statuses/ownership/confirmation/manual-CSV/multiple-log/archive semantics, provenance/index/baseline và cập nhật canonical docs trước code.
- [x] [P0] `M22.2` Tạo migration forward-only cho composite Flight Log lookup index; không tạo redundant counter/table/boolean và bổ sung migration verifier.
- [x] [P0] `M22.3` Implement canonical derived `confirmedFlightCount` bằng distinct Flight Plan cho Template aggregate và exact version aggregate, không N+1/cartesian inflation.
- [x] [P0] `M22.4` Mở rộng public-safe summary/detail và owner version DTO; giữ ownership/provenance immutability và không expose consumer/log/plan/telemetry/private analysis.
- [x] [P0] `M22.5` Implement card/detail/version presentation trung tính, disclaimer rõ và scoped Template cache invalidation sau Flight Log confirm/invalid.
- [x] [P0] `M22.6` Bổ sung API/Web/security tests cho zero/use-only/incomplete/invalid/confirmed/duplicate logs/distinct plans/non-template/V1-V2/privacy/cache/copy/accessibility và safety regressions.
- [x] [P0] `M22.7` Tạo runtime verifier MySQL cho count transitions/cross-user/version/index/query consistency, cleanup fixture và chạy migration/check/full validation/build/verifiers/browser QA nếu khả dụng.
- [x] [P0] `M22.8` Đối chiếu acceptance criteria, cập nhật evidence/inventory/core docs, chỉ đánh dấu M22 khi đạt gate và dừng trước Phase 4.

**Hoàn thành khi:** `useCount` và `confirmedFlightCount` phân biệt đúng; confirmed count derive từ canonical Flight Log theo distinct plan/version, không double-count hoặc rò privacy; UI không ám chỉ safety/legal approval; query/index/cache/tests/runtime/build đạt gate; Phase 4/5 không được triển khai.

# M23 — Template Rating Model & Eligibility (Giai đoạn 2 Phase 4A)

**Depends on:** source implementation `M16-M22`, Flight Plan provenance và Flight Log confirmation canonical. Browser/M15 evidence còn mở không chặn Phase 4A đã được change management phê duyệt.
**Ngoài phạm vi:** review text/card, comment/reply, report/moderation, admin rating queue, creator response, helpful vote, badge/notification, recommendation/ranking/trending, marketplace và Phase 4B/4C/5.

- [x] [P0] `M23.1` Audit docs/source/baseline; khóa eligibility, owner/status/delete, confirmed metadata, version provenance, aggregate/privacy/cache semantics và cập nhật canonical docs trước code.
- [x] [P0] `M23.2` Tạo migration/entity rating forward-only với score 1-5, unique user/template, FK template/version/user và index tối thiểu; không materialized counter/review text.
- [x] [P0] `M23.3` Implement canonical rating eligibility service từ persisted Flight Plan provenance, exact eligible versions và confirmed metadata reuse; chặn owner/unused/unavailable/version spoof.
- [x] [P0] `M23.4` Implement PUT/DELETE own rating idempotent, transaction/concurrency/validation/ownership đầy đủ và lifecycle retention.
- [x] [P0] `M23.5` Mở rộng public aggregate + authenticated detail context không N+1/cartesian inflation, không expose rater identity/private usage.
- [x] [P0] `M23.6` Implement discovery/detail rating presentation, accessible star radiogroup, eligible version context, edit/delete/loading/error/ineligible states và safe Vietnamese copy.
- [x] [P0] `M23.7` Centralize query keys/invalidation, chứng minh account cache isolation và không query eligibility per card.
- [x] [P0] `M23.8` Bổ sung migration/API/Web/security/regression tests cho CRUD, race, aggregate, multi-user, status, V1/V2, confirmed metadata, privacy, cache, a11y và safety independence.
- [x] [P0] `M23.9` Chạy runtime cross-user MySQL verifier, migration/check, full validation/build/verifiers/browser QA nếu khả dụng, cleanup fixture và cập nhật evidence.
- [x] [P0] `M23.10` Đối chiếu acceptance criteria, cập nhật inventory/core docs, chỉ đánh dấu M23 khi đạt gate và dừng trước Phase 4B.

**Hoàn thành khi:** một user đã persist plan được rating 1-5 cho exact used version, owner/unused/spoof bị chặn; aggregate/update/delete/concurrency/privacy/cache đúng; UI accessible và không mang safety semantics; migration/runtime/tests/build đạt gate; không có review/moderation/recommendation.

# M24 — Template Reviews (Giai đoạn 2 Phase 4B)

**Depends on:** source implementation `M16-M23`, exact Template Version provenance và Flight Log confirmation canonical. Browser/M15 evidence còn mở không chặn Phase 4B đã được change management phê duyệt.
**Ngoài phạm vi:** report/moderation/admin review queue, creator response, helpful vote/like, review media, public reviewer profile, recommendation/ranking/trending, spam ML/CAPTCHA và Phase 4C/5.

- [x] [P0] `M24.1` Audit docs/source/baseline; khóa Rating-Review relation, eligibility, lifecycle/delete, version, confirmed badge, privacy, metrics/query/cache semantics và cập nhật canonical docs trước code.
- [x] [P0] `M24.2` Tạo migration/entity Review forward-only với unique rating FK cascade, body plain text và timestamps; không duplicate score/user/version/confirmed state.
- [x] [P0] `M24.3` Implement transactional Rating + optional Review mutation, own Review delete, Rating cascade delete và strict body validation/lifecycle/concurrency.
- [x] [P0] `M24.4` Implement public paginated/sorted Review read model với reviewer presentation, exact-version confirmed badge, no N+1 và privacy đầy đủ.
- [x] [P0] `M24.5` Mở rộng detail/mutation/aggregate bằng `myReview` và `reviewCount` độc lập, không Cartesian inflation hoặc account cache leak.
- [x] [P0] `M24.6` Implement Rating/Review editor, Review list/cards/sort/page, loading/empty/error/retry, delete dialogs, safe Vietnamese copy và accessibility/responsive states.
- [x] [P0] `M24.7` Centralize scoped query keys/invalidation cho create/update/delete/account switch/Flight Log confirmation; không broad invalidate unrelated domains.
- [x] [P0] `M24.8` Bổ sung migration/API/Web/security/regression tests cho CRUD, eligibility, lifecycle, body/XSS, privacy, pagination/sort, metrics, V1/V2, confirmed badge, cache và safety independence.
- [x] [P0] `M24.9` Chạy runtime cross-user MySQL verifier, migration/check, full validation/build/verifiers/browser QA nếu khả dụng, cleanup fixture và cập nhật evidence.
- [x] [P0] `M24.10` Đối chiếu acceptance criteria, cập nhật inventory/core/README, chỉ đánh dấu M24 khi đạt gate và dừng trước Phase 4C.

**Hoàn thành khi:** Review là optional extension duy nhất của Rating; eligibility/version/confirmed/privacy/delete/count semantics đúng; public list và editor accessible; không N+1/cartesian/cache leak; migration/runtime/tests/build đạt gate; không triển khai report/moderation/recommendation.

# M25 — Template Report + Admin Moderation (Giai đoạn 2 Phase 4C)

**Depends on:** source implementation `M16-M24`, Admin RBAC/AuditLog, Redis security rate limiter và canonical Template/Review visibility. Browser/M15 evidence còn mở không chặn Phase 4C đã được change management phê duyệt.
**Ngoài phạm vi:** auto/AI moderation, anonymous report, appeal/notification, strike/trust score, user ban/Moderator role mới, creator reply/helpful vote, Rating-only/media/POI report riêng, public moderation history, recommendation/ranking/trending/nearby và Phase 5.

- [x] [P0] `M25.1` Audit docs/source/baseline; khóa report != moderation, HIDDEN/Review states, privacy, ownership, metrics, stale-use, rate-limit và audit policy; cập nhật canonical docs trước code.
- [x] [P0] `M25.2` Tạo migration/entity forward-only cho report FK chặt, one-OPEN concurrency guard, Review moderation state và Template moderation metadata; không fake report/hide hoặc mất history.
- [x] [P0] `M25.3` Implement authenticated Template/Review report commands với target/owner/author validation, taxonomy/details, duplicate race protection, re-report policy và Redis rate limit.
- [x] [P0] `M25.4` Implement Admin queue/detail grouped, bounded, paginated/filterable với target changed/unavailable context và DTO privacy không N+1.
- [x] [P0] `M25.5` Implement transactional Admin hide/restore Template, resolve/dismiss report, owner bypass/stale-use guards, required AuditLog và deterministic concurrency.
- [x] [P0] `M25.6` Implement transactional Admin hide/restore/remove Review, author remediation không tự restore, rating preservation, visible-only review count/query và creator anti-retaliation.
- [x] [P0] `M25.7` Implement user report dialogs, owner/reviewer moderation presentation, error/pending/success/a11y/responsive states và scoped Template/Review cache behavior.
- [x] [P0] `M25.8` Implement Admin moderation route/queue/detail/actions/confirmations, URL filters/pagination, account-isolated cache và responsive/accessibility states trong existing Admin shell.
- [x] [P0] `M25.9` Bổ sung migration/API/Web/security/concurrency/regression tests cho report, queue, moderation, audit, privacy, metrics/data preservation, stale client, cache và Phase 1B-4B invariants.
- [x] [P0] `M25.10` Chạy runtime cross-user/Admin verifier, migration/check, full validation/build/verifiers/browser QA nếu khả dụng, cập nhật evidence, đối chiếu acceptance criteria và dừng trước Phase 5.

**Hoàn thành khi:** report authenticated/validated/unique/rate-limited nhưng không auto-hide; Admin-only moderation và audit transaction đúng; HIDDEN/Review visibility, restore, privacy, stale-use, metrics/data preservation, concurrency, query/cache/UI states đạt gate; migration/runtime/tests/build/QA pass hoặc limitation môi trường được ghi rõ; Phase 5 không được triển khai.

# Task đầu tiên đề xuất

`M0.1 — Khởi tạo workspace cho apps/web và apps/api` là task đầu tiên.

Task này chỉ tạo khung workspace và package scripts tối thiểu, chưa dựng domain hay UI nghiệp vụ. Acceptance criteria:

- root workspace nhận diện được `apps/web` và `apps/api`;
- cả hai app chạy ở chế độ development bằng lệnh được ghi trong README;
- chưa thêm Redis, MySQL 8, TypeORM, auth hoặc module nghiệp vụ trước các task tương ứng;
- không có secret hoặc `.env` thật trong repository.

# Checklist áp dụng cho mỗi task

- [ ] Đọc lại section liên quan trong `spec.md`, `constitution.md`, `plan.md` và task này.
- [ ] Kiểm tra code hiện tại, dependency và database liên quan trước khi sửa.
- [ ] Xác định rõ file tạo/sửa; không thay đổi ngoài phạm vi task.
- [ ] Kiểm tra validation, RBAC và ownership ở backend.
- [ ] Thêm loading/error/empty/unsaved/outdated state khi task có UI.
- [ ] Thêm hoặc cập nhật test tương xứng với rủi ro.
- [ ] Chạy formatter, lint, type-check và test liên quan.
- [ ] Cập nhật docs/schema/OpenAPI khi hành vi thay đổi.
- [ ] Ghi rõ phần chưa hoàn thành; không giả lập dữ liệu như tính năng thật.
