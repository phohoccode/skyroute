# SkyRoute — Functional Inventory and Business Guide

> Khảo sát nền tại `main`, cập nhật Flight Plan Template Phase 1B từ worktree sau HEAD `51bd879`, ngày 2026-08-08. Trạng thái “có test” trong
> từng mục nghĩa là repository có test/verifier liên quan; kết quả chạy tại HEAD
> được ghi riêng ở mục 18 và Appendix B.

## 1. Executive summary

SkyRoute là hệ thống lập kế hoạch chuyến bay drone trước khi cất cánh. MVP cho
phép người vận hành quản lý drone và pin, thiết kế route theo waypoint, phân
tích vùng hạn chế, thời tiết, địa hình và mức tiêu thụ pin, sau đó tổng hợp
hard blocker, cảnh báo, confidence và Safety score thành báo cáo có thể truy
vết. Hệ thống không điều khiển drone và không coi điểm số là bảo đảm an toàn.

Hai vai trò nghiệp vụ là `USER` và `ADMIN`. `USER` thao tác trên dữ liệu thuộc
sở hữu của mình. `ADMIN` dùng được Workspace và có thêm khu vực quản trị user,
drone model, restricted zone, safety rule, audit và tình trạng vận hành. Backend
là biên bảo mật chính: global authentication/RBAC guard bảo vệ controller,
service tiếp tục giới hạn ownership và lifecycle.

Repository là pnpm monorepo gồm Next.js web và NestJS API. MySQL 8/InnoDB lưu dữ
liệu quan hệ và geometry SRID 4326; Redis phục vụ cache, distributed rate limit,
event và BullMQ; object storage lưu file CSV gốc. Ba pipeline nền chính là
flight analysis, malware scan và flight-log processing.

Qua kiểm tra source, phần lớn milestone M0-M14 có implementation, test hoặc
runtime verifier tương ứng. Tuy vậy, toàn bộ M15 acceptance/release còn chưa
đánh dấu; không có Playwright browser E2E; UI chỉnh sửa hồ sơ chưa tồn tại dù
API `PATCH /auth/me` đã có; report chỉ hỗ trợ in bằng trình duyệt, không có dịch
vụ PDF/export. Vì vậy dự án có độ phủ chức năng MVP cao nhưng chưa có bằng chứng
release acceptance hoàn chỉnh.

## 2. Phạm vi và phương pháp khảo sát

### Phạm vi

Đã lập danh mục và tìm kiếm trong 702 file thuộc:

| Khu vực            | Số file |
| ------------------ | ------: |
| `apps/api/src`     |     320 |
| `apps/api/test`    |     103 |
| `apps/api/scripts` |      42 |
| `apps/web/src`     |     151 |
| `apps/web/test`    |      57 |
| `apps/web/scripts` |      11 |
| `docs`             |      58 |

Ngoài ra đã kiểm tra `AGENTS.md`, manifests, CI, Docker Compose, Git history và
33 migration. Các thư mục generated/dependency (`node_modules`, `.next`,
`dist`, `coverage`, `.git`) không thuộc phạm vi nội dung.

### Phương pháp

1. Đọc nguồn quy tắc theo thứ tự bắt buộc: constitution, spec, plan, tasks.
2. Đối chiếu handoff/README với package manifests và source hiện tại.
3. Lập danh sách App Router routes, controller endpoints, module, entity,
   migration, queue/worker, test và verifier.
4. Truy vết các chuỗi quan trọng theo hướng UI → typed client → endpoint →
   DTO/guard → service/policy/transaction → entity hoặc worker.
5. Chỉ ghi “đã triển khai” khi có implementation và đường gọi. Checkbox trong
   `docs/tasks.md` không tự nó là bằng chứng.
6. Không đọc hoặc in giá trị secret, không chạy reset/revert hạ tầng và không
   thay đổi source.

### Quy ước mức hoàn thiện

- **Hoàn chỉnh và có test:** có frontend/backend cần thiết và test trực tiếp.
- **Đã triển khai nhưng validation runtime chưa được xác nhận:** có source và
  test/verifier, nhưng khảo sát không chứng minh luồng runtime với hạ tầng thật.
- **Triển khai một phần:** thiếu một mắt xích sản phẩm hoặc acceptance quan trọng.
- **Chỉ có backend/frontend/spec:** phạm vi hiện diện đúng như tên trạng thái.

## 3. Kiến trúc tổng thể

```mermaid
flowchart LR
    USER[USER] --> WEB[Next.js 16 / React 19]
    ADMIN[ADMIN] --> WEB
    WEB -->|REST + bearer token| API[NestJS 11 API]
    WEB -->|SSE progress| API
    API --> AUTH[Global authentication / RBAC]
    AUTH --> OWN[Ownership + lifecycle policies]
    OWN --> MYSQL[(MySQL 8 / InnoDB / Spatial)]
    OWN --> REDIS[(Redis cache / rate limit / events)]
    OWN --> BULL[BullMQ]
    BULL --> AW[Analysis worker]
    BULL --> SW[Malware scan worker]
    BULL --> PW[Flight-log processing worker]
    AW --> MYSQL
    SW --> OBJ[(S3-compatible object storage / MinIO)]
    PW --> OBJ
    PW --> MYSQL
    AW --> WEATHER[Open-Meteo weather]
    AW --> ELEVATION[Open-Meteo elevation]
    REDIS -->|published progress| API
```

### Ranh giới và thành phần

- `apps/web`: App Router, React Hook Form/Zod, TanStack Query, shared viewport
  shell, MapLibre và Terra Draw. Frontend route guard là UX, không phải biên
  quyền cuối.
- `apps/api`: global configuration validation, correlation ID, security
  headers, structured logging, auth/RBAC, DTO validation, domain services,
  TypeORM transaction và workers.
- MySQL: 28 entity/table hiện hành, primary key `BIGINT UNSIGNED
AUTO_INCREMENT`, JSON, datetime precision 3 và geometry SRID 4326.
- Redis: BullMQ, weather cache, auth/security rate limit, analysis event và
  operational state.
- Object storage: file flight-log gốc được ghi vào quarantine, scan rồi mới
  chuyển sang vùng trusted để xử lý.
- External providers: weather/elevation có timeout, bounded retry, cache,
  freshness, coverage và provenance.
- REST trả error envelope chuẩn kèm correlation ID; SSE chỉ dành cho tiến trình
  analysis thuộc ownership của principal.

### Phân biệt ba lớp chức năng

| Lớp                  | Ví dụ                                                                    |
| -------------------- | ------------------------------------------------------------------------ |
| Người dùng nhìn thấy | Login, quản lý drone/pin, wizard, report, flight logs, Admin UI          |
| Nghiệp vụ backend    | Ownership, snapshot, hard rules, READY policy, prediction metrics, audit |
| Hạ tầng hỗ trợ       | Redis, BullMQ, MinIO, logging, rate limit, health, DLQ                   |

## 4. Vai trò và quyền hạn

| Actor   | Quyền chính                                                    | Giới hạn                                                         |
| ------- | -------------------------------------------------------------- | ---------------------------------------------------------------- |
| Public  | Landing, login, register, CSV template/schema, health public   | Không đọc dữ liệu người dùng                                     |
| `USER`  | Workspace, drone/pin, flight plan, analysis/report, flight log | Chỉ dữ liệu có `owner_id` của mình                               |
| `ADMIN` | Toàn bộ quyền Workspace và các route `/admin/*`                | Không được tự lock/archive; không được loại bỏ active admin cuối |
| Worker  | Xử lý job bằng ID/snapshot đã kiểm tra                         | Không nhận actor tùy ý từ client                                 |

Global `AccessTokenAuthGuard` và roles guard bảo vệ API; `@Public()` là ngoại lệ
tường minh. User status `LOCKED`/`ARCHIVED`, session revoked/expired và token sai
đều làm mất quyền truy cập. Frontend `ProtectedRoute` xóa session không còn hợp
lệ và bảo toàn `returnTo` đã được kiểm tra; `RoleBoundary` chuyển user không có
vai trò đến `/forbidden`.

## 5. Bản đồ chức năng tổng quan

| ID  | Nhóm      | Chức năng                                   | USER  | ADMIN | Frontend | API           | Database      | Worker | Test | Trạng thái                                                |
| --- | --------- | ------------------------------------------- | ----- | ----- | -------- | ------------- | ------------- | ------ | ---- | --------------------------------------------------------- |
| F01 | Public    | Landing, error, navigation                  | Có    | Có    | Có       | Không áp dụng | Không áp dụng | Không  | Có   | Hoàn chỉnh và có test                                     |
| F02 | Auth      | Register/login/session/logout               | Có    | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F03 | Auth      | Profile/password/security                   | Có    | Có    | Một phần | Có            | Có            | Không  | Có   | Triển khai một phần                                       |
| F04 | Workspace | Dashboard                                   | Có    | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F05 | Drone     | User drone và battery                       | Có    | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F06 | Planning  | Flight-plan list/lifecycle                  | Có    | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F07 | Planning  | Wizard, waypoint, route map                 | Có    | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F08 | Analysis  | Submit, queue, retry, SSE                   | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F09 | Analysis  | Restricted-zone route check                 | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F10 | Analysis  | Weather                                     | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F11 | Analysis  | Terrain                                     | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F12 | Analysis  | Battery prediction                          | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F13 | Safety    | Hard rules, score, READY, report            | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F14 | Logs      | Manual log và CSV upload                    | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F15 | Logs      | Prediction metrics                          | Có    | Có    | Có       | Có            | Có            | Có     | Có   | Hoàn chỉnh và có test                                     |
| F16 | Admin     | User administration                         | Không | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F17 | Admin     | Drone-model catalog                         | Không | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F18 | Admin     | Restricted-zone lifecycle/import            | Không | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F19 | Admin     | Safety-rule lifecycle                       | Không | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F20 | Admin     | Audit log                                   | Không | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có test                                     |
| F21 | Admin     | Provider/operations status                  | Không | Có    | Một phần | Có            | Có            | Có     | Có   | Triển khai một phần                                       |
| F22 | Geometry  | Restricted-zone geometry editor             | Không | Có    | Có       | Có            | Có            | Không  | Có   | Đã triển khai nhưng validation runtime chưa được xác nhận |
| F23 | Platform  | Shared UI/accessibility/responsive          | Có    | Có    | Có       | Không áp dụng | Không         | Không  | Có   | Hoàn chỉnh và có test                                     |
| F24 | Planning  | Flight Plan Template, library, POI và media | Có    | Có    | Có       | Có            | Có            | Không  | Có   | Hoàn chỉnh và có runtime test                             |
| F25 | Evidence  | Template confirmed-flight usage             | Có    | Có    | Có       | Có            | Derived/index | Không  | Có   | Hoàn chỉnh và có runtime test                             |
| F26 | Community | Template rating model và eligibility        | Có    | Có    | Có       | Có            | Derived/index | Không  | Có   | Hoàn chỉnh và có runtime test                             |

### Các chuỗi end-to-end

**Chuỗi 1 — Chuẩn bị chuyến bay**

```text
Drone catalog → User drone → Battery → Flight plan → Waypoints
→ Analysis → Safety report → READY
```

Điểm kiểm soát: catalog phải active, drone/pin phải thuộc owner và chưa archive,
route phải đầy đủ, analysis phải còn áp dụng cho route/input hiện tại, không có
hard blocker và provider bắt buộc phải đủ mới/tin cậy.

**Chuỗi 2 — Phân tích an toàn**

```text
Route snapshot → Restricted zones → Weather → Terrain → Battery
→ Hard rules → Safety score → Report
```

Snapshot và các version/hash giữ lịch sử giải thích được. Hard blocker được
đánh giá độc lập và không thể bị điểm số 0-100 “bù” lại.

**Chuỗi 3 — Đối chiếu thực tế**

```text
Flight plan/analysis → Manual/CSV flight log → Scan → Processing
→ Samples → Prediction metrics
```

Log chỉ đủ điều kiện xác nhận khi có prediction reference, actual metrics và,
với CSV, scan/processing hoàn tất. Metrics không tự động hiệu chỉnh model.

Confirmed Template Usage derive từ chuỗi `FlightLog CONFIRMED → FlightPlan →
sourceTemplateId/sourceTemplateVersionId` và đếm distinct Flight Plan. Chỉ số
chỉ là bằng chứng lịch sử có nhật ký được xác nhận, không chứng nhận an toàn,
không công khai consumer/telemetry và không thay đổi analysis hiện hành.

**Chuỗi 4 — Quản trị dữ liệu an toàn**

```text
Draft → Preview/validate → Publish → Immutable historical version
→ Analysis provenance
```

Restricted zone và safety rule dùng version mới thay vì sửa bản lịch sử đã
publish; optimistic conflict và audit bảo vệ mutation.

## 6. Chức năng Public và Authentication

## F01 Landing, điều hướng và trang lỗi

### Mục đích nghiệp vụ

Giới thiệu đúng phạm vi SkyRoute, dẫn khách đến đăng ký/đăng nhập, cung cấp điều
hướng theo vai trò và trạng thái lỗi có hành động tiếp theo. Landing/report đều
duy trì disclaimer rằng hệ thống hỗ trợ lập kế hoạch, không điều khiển drone hay
bảo đảm an toàn tuyệt đối.

### Vai trò sử dụng

Public, `USER`, `ADMIN`.

### Điểm truy cập

`/`, `/forbidden`, global `404`, root/route-group error pages; Workspace và
Admin sidebars/drawers.

### Luồng nghiệp vụ chính

1. Khách mở landing và chọn đăng ký/đăng nhập.
2. Sau xác thực, navigation được lọc theo role.
3. Protected route chờ auth hydration rồi render shell hoặc redirect.
4. Route lỗi hiển thị retry/back/home phù hợp; unknown route dùng 404.

### Quy tắc nghiệp vụ

Không flash nội dung protected khi auth còn loading; Admin menu chỉ xuất hiện
cho `ADMIN`; active state dùng exact/prefix; mobile dùng Sheet; `returnTo` không
được trở thành open redirect.

### Dữ liệu liên quan

Không có bảng riêng. Dùng auth state và route pathname.

### Xử lý kỹ thuật

App Router pages, `ProtectedRoute`, `RoleBoundary`, `navigation.ts`,
`ViewportShell`, `AppShell`, `AdminShell`, Next error boundaries và
`nextjs-toploader`.

### Trạng thái và trường hợp lỗi

Auth loading, API/network unavailable có retry, forbidden, not found, generic
error và global error.

### Bằng chứng implementation

- Frontend: `apps/web/src/app`, `features/navigation/navigation.ts`,
  `features/auth/components/auth-boundaries.tsx`,
  `components/shared/viewport-shell.tsx`.
- Tests: `navigation-and-boundaries.spec.tsx`, `error-pages.spec.tsx`,
  `landing-actions.spec.tsx`, `app-shell.spec.tsx`, `admin-shell.spec.tsx`.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Không có browser E2E độc lập; hành vi lịch sử của top loader được kiểm bằng
component/static tests và build, không phải Playwright.

## F02 Đăng ký, đăng nhập, refresh, logout và session

### Mục đích nghiệp vụ

Thiết lập phiên có thể thu hồi cho người vận hành, ngăn tài khoản bị khóa/archive
truy cập và tự phục hồi access token ngắn hạn mà không làm lộ password.

### Vai trò sử dụng

Public cho register/login/refresh; `USER`/`ADMIN` cho logout và request protected.

### Điểm truy cập

`/register`, `/login`; `POST /auth/register|login|refresh|logout`,
`GET /auth/me`.

### Luồng nghiệp vụ chính

1. React Hook Form/Zod kiểm tra input.
2. API chuẩn hóa email, kiểm unique, hash password hoặc xác minh bcrypt.
3. Login tạo refresh session, cấp access/refresh token và ghi `lastLoginAt`.
4. Client lưu token trong `sessionStorage`, tải `/auth/me`.
5. Request 401 chỉ refresh một lần; refresh token được hash-lookup, khóa row,
   revoke và rotate transactionally.
6. Logout xóa local session trước, sau đó best-effort revoke server session.

### Quy tắc nghiệp vụ

Email unique; password không log/return; account phải `ACTIVE`; refresh
expired/revoked/invalid làm xóa local session; `sessionVersionRef` ngăn refresh
cũ khôi phục token sau logout; auth endpoints có Redis-backed rate limit.

### Dữ liệu liên quan

`users` 1-N `refresh_token_sessions`; chỉ token hash được lưu; session có expiry,
revoked timestamp và optional device metadata.

### Xử lý kỹ thuật

`AuthProvider` single-flight refresh; Nest global auth guard; `AuthService`,
`RefreshSessionService`, `TokenService`, auth rate-limit guard/store.

### Trạng thái và trường hợp lỗi

Field/form validation, invalid credentials, account locked/archived, expired/
revoked token, 429, API/network unavailable, unexpected server error.

### Bằng chứng implementation

- Frontend: `features/auth/components/login-form.tsx`,
  `register-form.tsx`, `providers/auth-provider.tsx`, `redirects.ts`.
- Backend: `modules/auth/auth.controller.ts`, `auth.service.ts`,
  `services/refresh-session.service.ts`, `rate-limit/*`.
- Database: user/refresh-session entities và identity/auth migrations.
- Tests: auth provider/form, login/register/refresh/rate-limit/session tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Token vẫn nằm trong `sessionStorage`; đây là quyết định source hiện tại và làm
token chịu rủi ro khi có XSS, dù M14 có client-bundle/security verifier.

## F03 Hồ sơ, đổi mật khẩu và session invalidation

### Mục đích nghiệp vụ

Cho user xem danh tính hiện tại, cập nhật tên hiển thị ở API và đổi password
theo cách thu hồi toàn bộ phiên.

### Vai trò sử dụng

`USER`, `ADMIN`.

### Điểm truy cập

UI `/settings/security`; API `GET/PATCH /auth/me`,
`POST /auth/change-password`.

### Luồng nghiệp vụ chính

1. Security form kiểm current/new/confirm password.
2. Backend khóa session/user, xác minh current password và cấm reuse.
3. Password hash được đổi và mọi refresh session active bị revoke.
4. Frontend xóa token/query cache và redirect login với trạng thái
   `passwordChanged`.

### Quy tắc nghiệp vụ

Không cho reuse password hiện tại; rate limit change-password; không trả hash;
thay đổi display name không đổi role/status.

### Dữ liệu liên quan

`users.password_hash`, `display_name`; `refresh_token_sessions.revoked_at`.

### Xử lý kỹ thuật

RHF/Zod change-password form; transaction trong `RefreshSessionService`;
`AuthProvider.clearAfterPasswordChange`.

### Trạng thái và trường hợp lỗi

Invalid current password, password reuse, validation, duplicate submit,
session invalidation, network/API unavailable.

### Bằng chứng implementation

- Frontend: `features/auth/components/change-password-form.tsx`.
- Backend: auth controller/service, `update-profile.dto.ts`,
  `change-password.dto.ts`, refresh-session service.
- Tests: `change-password-form.spec.tsx`, password/session API tests.

### Mức độ hoàn thiện

**Triển khai một phần.** Đổi password và đọc profile có UI; update display name
chỉ có backend, không tìm thấy form hoặc typed client gọi `PATCH /auth/me`.

### Khoảng trống hoặc rủi ro

Spec nêu cập nhật hồ sơ nhưng frontend chưa cung cấp điểm truy cập.

## 7. Chức năng Workspace USER

## F04 Dashboard theo ownership

### Mục đích nghiệp vụ

Tập trung công việc cần làm: recent plans, drone/battery readiness, cảnh báo và
quick actions để user tiếp tục draft hoặc xử lý điều kiện ngăn lập kế hoạch.

### Vai trò sử dụng

`USER`, `ADMIN` trong Workspace.

### Điểm truy cập

`/dashboard`, `GET /dashboard`.

### Luồng nghiệp vụ chính

1. Query tải dashboard theo principal.
2. API tổng hợp drone/pin active, cấu hình custom/standard và plan gần đây.
3. Latest analysis, provider freshness, blockers và rule-set hiện hành được
   ghép thành data state/alert/action.
4. UI hiển thị summary, alerts, recent plans/drones và loading/error/empty.

### Quy tắc nghiệp vụ

Mọi query có `owner_id`; create-plan action chỉ enabled khi có active drone và
battery; alert không dismissible và có basis/CTA/version policy.

### Dữ liệu liên quan

`users`, `user_drones`, `batteries`, `flight_plans`, `flight_analyses`,
provider snapshots, risk findings và safety evaluations.

### Xử lý kỹ thuật

TanStack Query → `DashboardController/Service`; aggregate queries và policy
`dashboard-alert.policy.ts`.

### Trạng thái và trường hợp lỗi

Skeleton, retryable error, empty recent data, stale input/provider data,
analysis failed và blocking findings.

### Bằng chứng implementation

- Frontend: `features/dashboard/components/dashboard-page.tsx`.
- Backend: `modules/dashboard/*`.
- Tests: `dashboard-page.spec.tsx`, dashboard service/policy tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Dashboard không có recent flight logs; source contract chỉ tổng hợp recent
plans và drones nên không được coi là tính năng đã có.

## F05 Quản lý drone và pin của user

### Mục đích nghiệp vụ

Tạo hồ sơ kỹ thuật làm đầu vào đáng tin cậy cho route và battery analysis. User
có thể dùng model chuẩn active hoặc khai báo cấu hình custom, rồi gắn nhiều pin
với capacity/health riêng.

### Vai trò sử dụng

`USER`, `ADMIN` trong Workspace.

### Điểm truy cập

`/drones`; `/drone-models`; CRUD `/drones`, `/batteries` và
`POST /drones/:id/batteries`.

### Luồng nghiệp vụ chính

1. UI tải catalog, owned drones và batteries.
2. User tạo/edit drone chuẩn hoặc custom; backend kiểm model active hoặc đủ
   custom specs.
3. User tạo/edit pin thuộc active owned drone.
4. Archive đổi status/timestamp thay vì hard delete.
5. Wizard chỉ cho chọn active drone/pin đúng quan hệ.

### Quy tắc nghiệp vụ

Ownership bắt buộc; standard model phải active; custom config được đánh dấu
`isCustomConfiguration`; health nằm trong giới hạn DTO; effective capacity
phản ánh health; archive idempotent theo service và dữ liệu referenced không bị
xóa cứng.

### Dữ liệu liên quan

`drone_models` 1-N `user_drones` 1-N `batteries`; user là owner; thông số custom
được lưu trên user drone, trạng thái `ACTIVE/ARCHIVED`.

### Xử lý kỹ thuật

Một management page với dialog/form RHF/Zod; typed `drone-api.ts`; service dùng
transaction và query ownership.

### Trạng thái và trường hợp lỗi

Loading/empty/error/retry, model archived, invalid spec/health/capacity,
ownership not found, double submit và archive confirmation.

### Bằng chứng implementation

- Frontend: `features/drones/*`.
- Backend: `modules/drone-catalog`, `modules/user-drones`.
- Database: drone-model/user-drone/battery entities và migrations.
- Tests: drone management/API/model/battery/ownership tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Không có route detail riêng cho drone hoặc battery; detail/edit nằm trong trang
management. Đây là thiết kế hiện tại, không phải endpoint thiếu.

## 8. Flight planning và route management

## F06 Danh sách và lifecycle Flight Plan

### Mục đích nghiệp vụ

Cho user tìm, tiếp tục, clone hoặc archive kế hoạch của mình và phân biệt draft,
analysis, ready, completed/cancelled.

### Vai trò sử dụng

`USER`, `ADMIN` với ownership.

### Điểm truy cập

`/flight-plans`, `/flight-plans/[id]`; list/detail/create/update/clone/delete và
`POST /flight-plans/:id/ready`.

### Luồng nghiệp vụ chính

1. List dùng server-side search/status/pagination.
2. Create lưu metadata, selected drone/pin và plan `DRAFT`.
3. Update hoặc replace waypoints kiểm expected route version.
4. Clone sao chép plan/waypoints thành draft mới của cùng owner.
5. Delete archive plan; READY chỉ qua policy chuyên biệt.

### Quy tắc nghiệp vụ

Owned/non-archived predicates; drone/pin active và cùng drone; input analysis
thay đổi sẽ clear READY provenance, chuyển về `DRAFT` và publish analyses cũ là
outdated; optimistic route version trả conflict.

### Dữ liệu liên quan

`flight_plans` 1-N `waypoints`, 1-N `flight_analyses`; FK owner, user drone,
battery; route geometry `LINESTRING SRID 4326`.

### Xử lý kỹ thuật

TanStack Query keys/invalidation; `FlightPlansController/Service`,
`FlightPlanStateTransitionService`, transactional waypoint store.

### Trạng thái và trường hợp lỗi

Loading/empty/filter no-result/error/retry; archived, missing dependency,
version conflict, invalid transition và READY ineligible.

### Bằng chứng implementation

- Frontend: `flight-plan-list-page.tsx`, `flight-plan-api.ts`.
- Backend: `modules/flight-plans/flight-plans.*`,
  `flight-plan-state-transition.service.ts`.
- Tests: flight-plan CRUD/list/archive/clone/state/ownership tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Không có UI transition `COMPLETED/CANCELLED` riêng được tìm thấy dù enum và state
machine hỗ trợ; luồng MVP tập trung DRAFT → ANALYZED → READY.

## F07 Wizard, waypoint và route calculation

### Mục đích nghiệp vụ

Dẫn user qua chọn drone, pin/thời gian và thiết kế route map-first mà không
submit trước khi user chủ động tạo/lưu plan.

### Vai trò sử dụng

`USER`, `ADMIN` với ownership.

### Điểm truy cập

`/flight-plans/new`, `/flight-plans/[id]`; wizard ba bước, RouteEditor/Map;
`PUT /flight-plans/:id/waypoints`, `GET .../route-calculation`.

### Luồng nghiệp vụ chính

1. Bước Drone chọn active owned drone.
2. Bước Battery/time chọn pin của drone, scheduled time, reserve.
3. Bước Route đặt một HOME và ít nhất một WAYPOINT, chỉnh altitude/speed/hover.
4. Submit rõ ràng mới create/update; route save tăng `routeVersion`.
5. Backend tạo POINT/LINESTRING, kiểm geometry/speed và tính segment, return-home,
   distance, travel/hover/reserve timeline.

### Quy tắc nghiệp vụ

Chính xác một HOME ở order 0, ít nhất một waypoint, order duy nhất, lat/lng/
altitude/speed/hover có giới hạn; speed không vượt model/custom specs; expected
route version bắt buộc khi replace; thay route làm analysis cũ outdated.

### Dữ liệu liên quan

`waypoints.location POINT SRID 4326`, `flight_plans.route_geometry LINESTRING
SRID 4326`, route version và calculation version `mvp-v1`.

### Xử lý kỹ thuật

RHF/Zod wizard, explicit `type="button"` cho Continue/Back, dynamic client-only
MapLibre, backend Zod + spatial WKT + geodesic calculation.

### Trạng thái và trường hợp lỗi

Step validation, selected battery archived/mismatch, unsaved changes, map
loading/error fallback, incomplete route, invalid geometry/speed, route conflict.

### Bằng chứng implementation

- Frontend: `flight-plan-wizard.tsx`, `route-editor.tsx`, `route-map.tsx`,
  `lazy-route-map.tsx`, flight-plan schemas.
- Backend: flight-plan DTO, route validation/calculation/geometry services.
- Tests: wizard, route editor/map/calculation, waypoint, route-version tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Regression tests có nhưng không thay thế test Chrome thật; không có Playwright
để chứng minh hydration/Strict Mode/MapLibre flow ở production-like browser.

## F24 Flight Plan Template Core và public discovery

### Mục đích nghiệp vụ

Cho phép người dùng lưu route hoàn chỉnh thành snapshot bất biến, quản lý template riêng tư,
công bố có chủ đích và dùng template đã công bố của người khác làm điểm bắt đầu cho Flight Plan mới.

### Vai trò sử dụng và quyền

- Owner xem và dùng `DRAFT/PUBLISHED`, sửa metadata, publish, unpublish và archive theo lifecycle.
- Non-owner chỉ discover, xem và dùng `PUBLISHED`; mọi mutation hoặc truy cập template private bị
  backend che bằng not found.
- `HIDDEN` có trong schema cho vận hành tương lai nhưng không có user action trong Phase 1B.

### Điểm truy cập và API

- UI: `/flight-plan-templates`, `/flight-plan-templates/:id`, `/flight-plan-templates/:id/use`.
- API: create, public list, `/mine`, permission-aware detail/use, metadata update và các action
  `/publish`, `/unpublish`, `/archive`.

### Dữ liệu và tính bất biến

`flight_plan_templates` giữ metadata/lifecycle và `current_version_id`.
`flight_plan_template_versions` cùng `flight_plan_template_version_waypoints` giữ snapshot route
bất biến. Flight Plan tạo từ template ghi cả `source_template_id` và
`source_template_version_id`, nhưng phải chọn device/time hiện hành và chạy analysis mới.

Migration `1784554000000` backfill template Phase 1A thành `DRAFT` version 1, không tự publish và
không xóa Flight Plan hiện có. Public DTO không trả source plan, owner ID/email, device hoặc
analysis output.

### Bằng chứng và mức hoàn thiện

- API tests: DTO privacy, lifecycle publish, cross-owner masking/use và migration backfill/rollback.
- Web tests: public/mine tabs, archive confirmation, publish privacy confirmation, public detail
  permission rendering và use-wizard regression.
- Runtime MySQL/API hai tài khoản đã xác minh DRAFT private, PUBLISHED discover/use, mutation chéo
  owner bị chặn, provenance version đúng và unpublish thu hồi quyền; dữ liệu QA đã được xóa.
- Manual browser QA chưa chạy vì phiên làm việc không có browser backend khả dụng.

### Phase 2A Advanced Discovery

Phạm vi được phê duyệt bổ sung search title/location, category, distance/duration, sort NEWEST/MOST_USED, stable pagination, URL state và map/card discovery. Location được enrich một lần từ route centroid và có thể null; discovery list không gọi external provider. Route summary là metadata deterministic của immutable version. Popularity dựa trên Flight Plan provenance thật; MOST_SAVED và toàn bộ Personal Library hoãn sang Phase 2B.

- Migration `AddFlightPlanTemplateDiscovery1784555000000` đã chạy trên MySQL development: route summary của version cũ được backfill, schema/index được xác minh và `migration:check` không còn pending.
- Runtime API với user QA tạm xác nhận `NEWEST`, `MOST_USED`, search title, category/range intersection, summary/privacy DTO, invalid range `400` và cross-owner archive `404`; user/session QA đã được xóa.
- Full lint, type-check, 572 API tests, 610 web tests và production build pass. Focused map lifecycle test xác nhận filter/selection không remount MapLibre instance.
- Browser binding không khả dụng nên chưa thể hoàn tất manual responsive/keyboard/browser QA. `verify:ui-language-vi` và `verify:ui-motion` còn fail ở các file baseline ngoài Flight Plan Template; visual consistency và internal-code verifier pass.

### Phase 2B Personal Library — implementation và evidence

- Baseline `main` tại `4406b8a`: worktree sạch; format, lint, strict type-check và Template Core verifier pass (`17` API + `39` Web focused tests).
- Baseline verifier ngoài template: language fail do `occurrences` trong admin safety-rule files; motion fail do các exception/motion class ở Drone, Flight Logs và Flight Plan wizard; dialog audit fail do `file-dropzone.tsx`. Visual consistency, internal-code và form validation audits pass.
- Không có saved/favorite table hoặc pending version pointer trước Phase 2B. “Mẫu của tôi” dùng ownership, “Đã lưu” sẽ dùng preference persistence duy nhất, “Đã sử dụng” derive từ `flight_plans.source_template_id/source_template_version_id` và không tạo bảng used.
- Thiết kế version tối thiểu thêm một `pendingVersionId`: public tiếp tục đọc current version; owner snapshot source plan của mình, preview tối đa một pending rồi publish con trỏ atomically. Metadata edit không tạo version; old version/provenance không mutate.
- Scope đã phê duyệt chỉ gồm Save/Unsave, Saved/Used, owner metadata và route version lifecycle. Rating/review/media/verified flight/recommendation/social tiếp tục deferred.
- Migration `AddFlightPlanTemplatePersonalLibrary1784556000000` đã chạy trên MySQL development và không còn pending. Schema gồm saved relation unique, pending-version composite FK, source-plan provenance và usage index; không backfill dữ liệu giả.
- Runtime verifier dùng database tạm và hai tài khoản xác nhận save race idempotent, Saved/MOST_SAVED, Used privacy, metadata update, owner-only one-pending race, publish V2, V1 bất biến, use mới khóa V2, unpublish và unsave; dữ liệu tạm được dọn tự động.
- `verify:m18-personal-library` pass `33` API tests + runtime và `43` web focused tests; full suite pass `582` API + `613` web tests. Format, lint, strict type-check và production build pass.
- Browser backend không khả dụng nên manual browser QA không chạy. Language, motion và dialog verifier vẫn fail đúng baseline ngoài M18; visual consistency (`139` tests), internal-code và form-validation verifier pass.

### Phase 2C Metrics & UX Hardening — baseline và responsibility map

- Baseline `main` tại `4bcf8fa`: worktree sạch; format check, lint, strict type-check và `verify:m18-personal-library` pass (`33` API + runtime hai account + `43` Web focused tests).
- Backend metric owner là `template-library-metrics.ts`; response mapper dùng chung list/detail. Discovery/Mine query do `FlightPlanTemplatesService` sở hữu, Saved/Used do `FlightPlanTemplateLibraryService`, version lifecycle do `FlightPlanTemplateVersionService`.
- Frontend list page sở hữu URL/tab/query orchestration; shared results sở hữu Discovery/Mine/Saved cards; Used results giữ historical presentation; detail page sở hữu metadata/lifecycle; version panel sở hữu pending workflow; API file sở hữu query keys. `flight-plan-template-cache.ts` là invalidation matrix tập trung theo mutation.
- M19 đã đổi coordinated wire field thành `useCount`, dùng shared card/detail metric, phân biệt loading/background refresh/empty/filter-empty/error, giữ previous data chỉ trong cùng response shape, recovery last page và giải thích pending-version action. Detail/version key tách namespace; không còn broad Template root invalidation.
- Metric strategy là aggregate trực tiếp, không có materialized counter. Save relation không soft-delete; use count dựa trên Flight Plan provenance và gồm archived row còn tồn tại. Không cần migration/env/dependency Phase 2C.
- `verify:m19-template-hardening` pass `35` API tests + runtime creator/hai consumer + `51` Web focused tests. Full suite pass `584` API và `618` Web tests; build/migration gate pass. Browser unavailable và các verifier baseline ngoài Template được ghi tại `docs/m19-template-metrics-ux-hardening.md`.

### Phase 3A Template Points of Interest — approved baseline

- Baseline `main` tại `71fdfe8`: worktree sạch; format check, lint, strict type-check, `28` API focused tests và `109` Web Template/Wizard/Route tests pass trước implementation.
- Canonical source được khóa tại `FlightPlanTemplateVersionWaypoint`; POI không thuộc Template root, Flight Plan nguồn hoặc global place catalog. Taxonomy tối thiểu `VIDEO|PHOTO|SCENIC`; không thêm hover/location/coordinate trùng dữ liệu hiện có.
- Chỉ pending version owner được edit; current/published/historical version read-only. Public summary/detail sẽ derive POI từ current version, historical owner preview từ pinned version. Use-template không copy POI vào Flight Plan và không thay đổi Restricted Zones, weather, Safety Rules, battery hoặc Analysis.
- Scope M20 chỉ gồm nullable schema, strict API, public presentation, pending editor, scoped cache và regression/runtime evidence. Media, verified flight, review/rating/search/recommendation/social tiếp tục deferred.

### Phase 3B Template Media — implemented

- Baseline `main` tại `989e343`: worktree sạch; format check, lint, strict type-check, 55 API focused tests và 67 Web Template/POI/upload tests pass trước implementation. AWS SDK chỉ cảnh báo Node 20 support horizon, không có test failure.
- Existing object storage là S3-compatible private bucket và config/client factory; upload abstraction/scanner/storage cụ thể đang thuộc Flight Logs. Phase 3B reuse object-storage config nhưng giữ Template adapter riêng, không import Flight Log upload/scanner service.
- Media thuộc Template root; Cover chọn từ Gallery, không có upload pipeline thứ hai. Sanitized CARD/FULL WebP derivatives là public artifact; raw input không lưu. Limits canonical: JPEG/PNG/WebP, 8 MiB, 8 ảnh, 12.000 px/chiều, 40 MP, signed URL TTL 300 giây.
- POI-specific media defer Phase 3B.1 vì immutable version waypoint không có cross-version identity ổn định. Scope M21 không gồm video, verified flight, rating/review/recommendation hoặc social/community.
- Migration `AddFlightPlanTemplateMedia1784558000000` thêm Gallery entity và composite Cover FK cùng Template theo hướng forward-only. Existing Template không ảnh tiếp tục hợp lệ; runtime và CLI cùng dùng một database config, migration đã chạy idempotent trên MySQL development và `migration:check` không còn pending.
- Backend xử lý JPEG/PNG/WebP tĩnh bằng Sharp, normalize orientation, strip EXIF, re-encode CARD/FULL WebP, lưu private object bằng server-generated key và chỉ ký URL sau ownership/visibility check. API owner hỗ trợ upload, metadata, strict reorder, set Cover và remove; DRAFT/PUBLISHED/HIDDEN mutable, ARCHIVED read-only.
- Frontend có owner Gallery manager, shared uploader, Cover trên cards, public Gallery/lightbox, empty/error/loading states và scoped cache invalidation. Summary chỉ nhận Cover; detail mới nhận Gallery; raw key và private source data không đi qua public DTO.
- Verifier M21 chạy trên MySQL/MinIO thật đã xác minh owner/viewer IDOR, ARCHIVED guard, Cover/order, sanitized WebP không EXIF, hai upload cạnh tranh một slot chỉ nhận một media và dọn derivative thất bại, sau đó xóa sạch row/object fixture. Final gate đạt 50 API + 59 Web focused tests, 599 API + 626 Web full tests, format/lint/type-check/build và migration check. Browser binding không khả dụng nên manual browser QA được ghi là limitation môi trường; Web/API HTTP runtime và automated accessibility tests đều đạt.

## 9. Analysis và safety report

## F08 Analysis submission, queue, retry và SSE

### Mục đích nghiệp vụ

Chạy phân tích nặng bất đồng bộ, giữ request nhanh, phát progress và cho phép
retry có kiểm soát mà vẫn truy vết snapshot/version đã dùng.

### Vai trò sử dụng

`USER`, `ADMIN` có ownership; system worker.

### Điểm truy cập

Submit `POST /flight-plans/:id/analyses`; read/retry/weather-refresh/SSE dưới
`/analyses/:id`.

### Luồng nghiệp vụ chính

1. Submission khóa plan, kiểm complete route và dependencies.
2. Snapshot canonical được hash; idempotency key ngăn tạo trùng.
3. Analysis/segments được ghi `QUEUED`, plan chuyển `ANALYZING`, job được enqueue.
4. Worker claim idempotently, xác minh job/snapshot/segment rồi chạy pipeline.
5. Lifecycle update progress và publish event; complete/fail cập nhật plan.
6. UI nghe SSE, fallback query refetch và cho retry khi phù hợp.

### Quy tắc nghiệp vụ

Rate limit submit/retry/auxiliary; ownership trên mọi read/SSE; retry liên kết
`retryOfAnalysisId`; terminal job xử lý lại là no-op; bounded attempts/backoff/
timeout; non-retryable vào DLQ.

### Dữ liệu liên quan

`flight_analyses`, `analysis_segments`, provider/weather/terrain/battery/rule
children; JSON input snapshot, hashes, job/lifecycle version, progress/failure.

### Xử lý kỹ thuật

BullMQ analysis queue/worker; Redis event publication; SSE observable;
correlation context và operational metrics/logging.

### Trạng thái và trường hợp lỗi

`QUEUED/RUNNING/COMPLETED/FAILED`; detailed progress stages; enqueue rollback,
snapshot mismatch, provider/job timeout, exhausted retry, stale/outdated result.

### Bằng chứng implementation

- Frontend: `analysis-panel.tsx`, `analysis-api.ts`,
  `hooks/use-analysis-progress.ts`.
- Backend: `modules/analyses/*`.
- Database: analysis entities/migrations.
- Tests/verifiers: queue, lifecycle, snapshot, SSE, retry, M5/M6 verifiers.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Runtime Redis/worker/SSE tại HEAD chỉ được xác nhận nếu verifier/hạ tầng được
chạy; unit/e2e-style tests không phải bằng chứng provider thật.

## F09 Restricted-zone route analysis

### Mục đích nghiệp vụ

Phát hiện route giao vùng cấm hoặc đến gần vùng cảnh báo, trả vị trí, khoảng
cách, severity và nguồn để operator hiểu vì sao plan bị block/cảnh báo.

### Vai trò sử dụng

System worker; `USER`/`ADMIN` đọc kết quả thuộc plan của mình.

### Điểm truy cập

Analysis pipeline; `GET /analyses/:id/restricted-zones`; map/report.

### Luồng nghiệp vụ chính

1. Lọc zone `ACTIVE` trong effective window và candidate envelope.
2. MySQL spatial query kiểm intersection/distance từng segment.
3. Persist provider snapshot và normalized risk findings.
4. UI tô layer zone, chọn finding và focus segment/geometry.

### Quy tắc nghiệp vụ

`PROHIBITED` intersection là blocker; proximity/warning theo threshold config;
altitude/effective dates được xét; snapshot lưu source/version/hash; không dùng
phép tính pixel phía client.

### Dữ liệu liên quan

`restricted_zones.geometry MULTIPOLYGON SRID 4326`, route/segment geometry,
`risk_findings`, `analysis_provider_snapshots`.

### Xử lý kỹ thuật

`RestrictedZoneSpatialQueryService`,
`RestrictedZoneAnalysisProviderService/ReadService`, MySQL `ST_*`; frontend
GeoJSON MapLibre layers.

### Trạng thái và trường hợp lỗi

No findings, nearby/intersected, blocked/warning, invalid geometry, unavailable
or historical data provenance.

### Bằng chứng implementation

- Frontend: `restricted-zone-results.tsx`, `restricted-zone-map.ts`.
- Backend: analysis restricted-zone services và restricted-zone spatial service.
- Tests/verifiers: restricted-zone spatial/provider/read tests, M6 verifier.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Kết quả chỉ phản ánh dataset đã publish trong hệ thống, không chứng minh bao phủ
mọi hạn chế hàng không ngoài đời thực.

## F10 Weather analysis

### Mục đích nghiệp vụ

Đánh giá gió, gust, mưa, nhiệt độ và visibility theo route/thời gian dự kiến,
kèm freshness/coverage/confidence thay vì biến thiếu dữ liệu thành kết luận tốt.

### Vai trò sử dụng

System worker; `USER`/`ADMIN` đọc và refresh weather.

### Điểm truy cập

Pipeline; `GET /analyses/:id/weather`; `POST .../weather/refresh`; report/UI.

### Luồng nghiệp vụ chính

1. Chọn sample points theo route/timeline.
2. Cache lookup theo vị trí/thời gian/provider.
3. Open-Meteo request với timeout, retry, concurrency và total budget.
4. Normalize snapshots; evaluate thresholds theo drone/rules.
5. Persist provider metadata/findings; refresh tạo analysis mới với bypass cache.

### Quy tắc nghiệp vụ

Giới hạn sample/concurrency; stale fallback có max age; coverage dưới ngưỡng
giảm confidence; wind vượt kỹ thuật có thể block; precipitation/visibility tạo
warning; mọi value có provider/fetched/forecast/expiry metadata.

### Dữ liệu liên quan

`analysis_weather_snapshots`, provider snapshots, risk findings; normalized JSON
conditions và quality metadata.

### Xử lý kỹ thuật

Provider registry, Open-Meteo adapter, Redis cache, retry helper, weather
collection/evaluation/read services.

### Trạng thái và trường hợp lỗi

Fresh/cache hit/stale/partial/unavailable, timeout, unsupported forecast,
low coverage và manual refresh.

### Bằng chứng implementation

- Frontend: `weather-results.tsx`, `weather-format.ts`.
- Backend: `modules/weather/*`.
- Tests/verifiers: provider, cache, sampling, confidence/evaluation tests;
  M7 verifiers.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Open-Meteo availability và forecast accuracy là dependency ngoài hệ thống;
runtime network thật chưa được suy ra từ test mock.

## F11 Terrain analysis

### Mục đích nghiệp vụ

Ước tính elevation và ground clearance dọc route, cảnh báo clearance thấp hoặc
địa hình thay đổi nhanh mà không tuyên bố phát hiện vật cản thời gian thực.

### Vai trò sử dụng

System worker; `USER`/`ADMIN` đọc kết quả.

### Điểm truy cập

Pipeline; `GET /analyses/:id/terrain`; analysis/report UI.

### Luồng nghiệp vụ chính

1. Sampling route theo khoảng cách và giới hạn điểm.
2. Provider lấy elevations theo batch.
3. Tính clearance, elevation change, coverage/resolution.
4. Persist samples, provider snapshot và findings.

### Quy tắc nghiệp vụ

Min clearance/change warning từ config; thiếu dữ liệu làm giảm confidence;
coverage và horizontal resolution phải được công bố; không nội suy thành vật
cản không có dữ liệu.

### Dữ liệu liên quan

`analysis_terrain_samples` với POINT SRID 4326, elevation/clearance/status/source
metadata; provider snapshots/findings.

### Xử lý kỹ thuật

Open-Meteo elevation provider, sampling/collection/evaluation/read services.

### Trạng thái và trường hợp lỗi

Complete/partial/unavailable sample, provider timeout, low coverage/resolution,
clearance/elevation warnings.

### Bằng chứng implementation

- Frontend: `terrain-results.tsx`.
- Backend: `modules/terrain/*`.
- Tests/verifiers: terrain provider/sampling/analysis/read tests; M8 verifier.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Đây là elevation terrain, không phải obstacle/building database hay sensor
real-time; UI/report phải giữ disclaimer này.

## F12 Battery prediction và timeline

### Mục đích nghiệp vụ

Ước tính dải tiêu thụ và pin còn lại ở từng waypoint/return-home, dùng health và
điều kiện mission để quyết định reserve có an toàn theo cả upper-consumption
scenario hay không.

### Vai trò sử dụng

System worker; `USER`/`ADMIN` đọc kết quả.

### Điểm truy cập

Pipeline; `GET /analyses/:id/battery`; battery timeline/report.

### Luồng nghiệp vụ chính

1. Resolve effective battery/drone/route/weather inputs từ immutable snapshot.
2. Áp dụng formula/config version cho baseline và factor adjustments.
3. Tính lower/expected/upper consumption, reserve margin và breach point.
4. Phân bổ consumption vào timeline outbound/return-home.
5. Persist estimate, timeline và blocker findings.

### Quy tắc nghiệp vụ

Health điều chỉnh usable capacity; scenario upper là cơ sở hard reserve; thiếu
input trả unavailable thay vì tự đoán; formula/factor/distribution/reserve
version/hash và assumptions bắt buộc được lưu.

### Dữ liệu liên quan

`analysis_battery_estimates`, `analysis_battery_timeline_points`,
`risk_findings`; decimal precision cao, reason codes và JSON breakdown.

### Xử lý kỹ thuật

Pure estimator + persistence/read services; worker ghép weather samples; UI
timeline/tooltips giải thích factor/confidence.

### Trạng thái và trường hợp lỗi

Available/unavailable, confidence/reasons, reserve pass/fail, first breach,
capacity breach và missing weather/spec.

### Bằng chứng implementation

- Frontend: `battery-results.tsx`.
- Backend: `modules/battery-estimation/*`.
- Tests/verifiers: formula, timeline, persistence/read/blocker tests; M9.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Prediction là estimate có uncertainty, không phải telemetry hay bảo đảm thời
lượng bay thực.

## F13 Safety rules, score, READY và report

### Mục đích nghiệp vụ

Tách quyết định “không được READY” khỏi điểm rủi ro tương đối, đồng thời tạo báo
cáo giải thích được bằng rule evidence, provider và version provenance.

### Vai trò sử dụng

System worker; `USER`/`ADMIN` đọc report và owner yêu cầu READY.

### Điểm truy cập

Analysis pipeline; `/flight-plans/[id]/report`; `GET .../report`;
`POST .../ready`.

### Luồng nghiệp vụ chính

1. Resolve published rule set hiệu lực và snapshot hash.
2. Normalize/validate findings rồi chạy hard rules.
3. Persist từng rule result và safety evaluation.
4. Chỉ chấm score 0-100 cho non-blocking penalties.
5. Report tổng hợp plan, analysis, findings, providers, weather, terrain,
   battery, score và provenance.
6. READY policy tái kiểm tra latest/current/completed analysis trước transition.

### Quy tắc nghiệp vụ

Hard blocker không bị score thay thế; READY yêu cầu score/confidence tối thiểu
80, safety `READY_CANDIDATE`, không blocker/unresolved, restricted-zone/weather/
terrain provider `FRESH`, coverage đạt và upper battery reserve pass. Input/rule
hash/version phải còn current.

### Dữ liệu liên quan

Safety rule sets/rules, evaluations, rule results, penalties, risk findings;
READY provenance trên flight plan.

### Xử lý kỹ thuật

Hard-rule/scoring services trong worker; ready eligibility/policy transaction;
report service và print-friendly React page (`window.print()`).

### Trạng thái và trường hợp lỗi

`BLOCKED/WARNING/READY_CANDIDATE`, outdated/not-latest, historical policy,
missing/stale provider, low confidence/score, reserve fail, conflict.

### Bằng chứng implementation

- Frontend: `analysis-panel.tsx`, `flight-plan-report-page.tsx`,
  report/status/action helpers.
- Backend: `modules/safety-rules/*`, ready policy/service, report service.
- Tests/verifiers: hard rules, scoring, ready/report e2e-style tests; M10.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Chỉ có print dialog của browser; không tìm thấy PDF generation, downloadable
report artifact hay export endpoint.

## 10. Flight logs và prediction metrics

## F14 Manual flight log, CSV upload và governance

### Mục đích nghiệp vụ

Thu nhận kết quả chuyến bay thực tế để user xác nhận chất lượng và so sánh với
prediction đã chụp tại thời điểm phân tích. CSV không được tin cậy trước khi qua
quarantine, malware scan và processing.

### Vai trò sử dụng

`USER`, `ADMIN` với ownership; scan/processing workers.

### Điểm truy cập

`/flight-logs`, `/flight-logs/[id]`; create/upload/list/detail/update/confirm/
mark-invalid; public CSV template/schema endpoints.

### Luồng nghiệp vụ chính

1. Manual create gắn owned flight plan và analysis reference hợp lệ.
2. CSV upload kiểm multipart metadata, size, filename, content sniffing, headers
   và schema version; tính SHA-256 và lưu object quarantine.
3. Source/log/scan state được commit rồi scan job enqueue.
4. Scan clean chuyển object sang trusted và enqueue processing; infected/failed
   giữ quarantine theo retention policy.
5. Processing parse/normalize samples và tạo prediction metrics.
6. User review, update manual log, confirm hoặc mark invalid.

### Quy tắc nghiệp vụ

Owned plan/log; CSV size tối đa từ env; content phải khớp CSV, không chỉ MIME;
checksum/provenance lưu bất biến; update chỉ cho manual log; confirm yêu cầu
prediction, duration/distance/battery, CSV scan clean và processing completed;
GPS anomaly cần review; invalid/low-quality không eligible.

### Dữ liệu liên quan

`flight_logs`, source files, security events, processing runs, samples và
prediction metrics; object key/checksum/schema/scan/processing revision.

### Xử lý kỹ thuật

RHF/dialog và file upload control; multipart controller; S3-compatible storage;
BullMQ scan và processing queues/workers; ClamAV hoặc deterministic test scanner;
quarantine cleanup scheduler.

### Trạng thái và trường hợp lỗi

Upload validation/rate limit, quarantine, scan queued/scanning/clean/infected/
failed, processing queued/running/completed/failed/enqueue-failed, log
incomplete/confirmed/invalid, retry và cleanup.

### Bằng chứng implementation

- Frontend: `features/flight-logs/*`, shared file upload components.
- Backend: `modules/flight-logs/*`.
- Database: sáu flight-log entities và migrations.
- Tests/verifiers: CSV contract/validator/upload/storage/scan/processing/log UI
  tests; M11 and M14 quarantine verifiers.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

ClamAV thực là dependency vận hành; khi chưa cấu hình, file vẫn ở quarantine và
provider status báo không sẵn sàng. Unit scanner không chứng minh daemon thật.

## F15 Prediction metrics

### Mục đích nghiệp vụ

Định lượng chênh lệch predicted/actual cho duration, distance và battery nhằm
giúp user hiểu độ chính xác của một analysis cụ thể mà không tự động thay đổi
formula/model.

### Vai trò sử dụng

System processing worker; `USER`/`ADMIN` đọc owned log detail.

### Điểm truy cập

Tự sinh sau CSV processing hoặc được đọc cùng `/flight-logs/:id`; detail UI.

### Luồng nghiệp vụ chính

1. Flight log chọn explicit analysis hoặc latest applicable prediction snapshot.
2. Processing chuẩn hóa actual metrics.
3. Worker tính absolute/signed/percentage error theo metric code.
4. Metrics được persist cùng source/version và hiển thị trong detail.
5. Confirm/invalid/update đồng bộ `qualityEligible`.

### Quy tắc nghiệp vụ

Không so sánh khi predicted/actual thiếu; tránh chia zero; metric giữ analysis/
formula provenance; quality thấp không eligible; policy
`isEligibleForAutomaticModelCalibration()` luôn trả `false`.

### Dữ liệu liên quan

`prediction_metrics` N-1 `flight_logs`, optional analysis provenance, metric code,
predicted/actual/error và quality eligibility.

### Xử lý kỹ thuật

Calculation/persistence trong flight-log processing worker; frontend detail
render metrics và missing-data states.

### Trạng thái và trường hợp lỗi

Metric available/unavailable, missing reference, incomplete processing,
ineligible quality và invalid log.

### Bằng chứng implementation

- Frontend: `flight-log-detail-page.tsx`, flight-log types/API.
- Backend: processing worker, flight-log service/governance policy.
- Database: `prediction-metric.entity.ts`.
- Tests/verifiers: prediction metric, processing and detail component tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Không có aggregate model-calibration dashboard; source chủ động cấm automatic
calibration.

## 11. Chức năng quản trị ADMIN

## F16 Quản trị user

### Mục đích nghiệp vụ

Cho admin tìm và xem account, khóa phiên truy cập, mở khóa hoặc archive tài
khoản trong khi bảo vệ chính admin thao tác và active admin cuối.

### Vai trò sử dụng

`ADMIN`.

### Điểm truy cập

`/admin/users`, `/admin/users/[id]`; list/detail và action lock/unlock/archive.

### Luồng nghiệp vụ chính

1. UI gửi search/role/status/page đến server-side list.
2. Admin mở detail hoặc confirmation action.
3. Backend khóa target row, kiểm actor/expectedUpdatedAt/lifecycle.
4. Lock/archive revoke refresh sessions.
5. Mutation và required audit được commit cùng transaction; query caches
   invalidate.

### Quy tắc nghiệp vụ

Không self-lock/archive; không lock/archive active admin cuối; archived account
không restore/chuyển trạng thái; unlock chỉ `LOCKED → ACTIVE`; optimistic
conflict bằng expected timestamp; frontend không gửi actor/owner tùy ý.

### Dữ liệu liên quan

`users`, `refresh_token_sessions`, `audit_logs`.

### Xử lý kỹ thuật

Admin typed client/TanStack Query, dialogs/badges; management service dùng
pessimistic lock và `AuditLogService.executeRequiredWithAudit`.

### Trạng thái và trường hợp lỗi

Loading/empty/error/retry, self-action disabled, last-admin, version conflict,
audit failure, archived/read-only và action loading.

### Bằng chứng implementation

- Frontend: `admin-users-page.tsx`, `admin-user-detail-page.tsx`.
- Backend: admin management controller/service/DTO.
- Tests/verifiers: admin pages, user concurrency/status/audit tests; M12 verifier.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Không có restore archived user endpoint/UI; đây không phải chức năng hiện hành.

## F17 Quản trị Drone Model catalog

### Mục đích nghiệp vụ

Duy trì catalog thông số chuẩn có version để user chọn drone model ổn định và
analysis lịch sử không bị thay đổi ngầm.

### Vai trò sử dụng

`ADMIN` mutate; authenticated Workspace đọc model active.

### Điểm truy cập

`/admin/drone-models`, detail; Admin CRUD/publish/archive/create-version;
`GET /drone-models` cho Workspace.

### Luồng nghiệp vụ chính

1. Admin tạo `DRAFT` và nhập thông số với units rõ.
2. Chỉ draft được edit/preview ở UI.
3. Publish chuyển draft thành `ACTIVE`.
4. Thay đổi sau publish dùng create-version để copy sang draft mới.
5. Archive làm model read-only và loại khỏi catalog chọn mới.

### Quy tắc nghiệp vụ

Unique manufacturer/model/version; DTO giới hạn mass, speed, flight time, wind;
expectedUpdatedAt chống ghi đè; active/archived immutable; mutation required
audit; publish/archive invalidate public catalog cache.

### Dữ liệu liên quan

`drone_models` 1-N `user_drones`; status, version/sourceVersion, specs và
archived/published timestamps.

### Xử lý kỹ thuật

Admin forms/list/detail, TanStack mutations; transactional management service,
row lock và audit.

### Trạng thái và trường hợp lỗi

Loading/empty/error, validation, duplicate version, conflict, double submit,
draft editable, active/archived read-only.

### Bằng chứng implementation

- Frontend: admin drone-model pages/form, admin API.
- Backend: `modules/drone-catalog`, admin management service/controller.
- Tests/verifiers: admin model UI, DTO/lifecycle/concurrency/audit tests.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Enum có `INACTIVE` nhưng không tìm thấy action quản trị chuyển đến trạng thái
này; lifecycle UI/API thực dùng DRAFT/ACTIVE/ARCHIVED.

## F18 Quản trị Restricted Zone

### Mục đích nghiệp vụ

Quản trị dataset spatial có nguồn và effective window để analysis dùng đúng
phiên bản đã kiểm duyệt, đồng thời hỗ trợ import batch mà không làm hỏng lịch sử.

### Vai trò sử dụng

`ADMIN`.

### Điểm truy cập

`/admin/restricted-zones`, detail; list/create/update/preview/publish/archive/
version và GeoJSON import preview/commit.

### Luồng nghiệp vụ chính

1. Admin tạo draft thủ công hoặc preview GeoJSON import.
2. Client và MySQL cùng validate Polygon/MultiPolygon, holes, bounds, complexity.
3. Preview trả normalized geometry, hash và summary.
4. Publish kiểm expectedUpdatedAt và optional preview geometry hash.
5. Active/archived chỉ đọc; create-version tạo draft mới.
6. Mọi mutation được audit.

### Quy tắc nghiệp vụ

Chỉ draft editable; SRID 4326 và long-lat; valid geometry/bounds/effective
window/altitude; unique source name/id/version; row version và expected timestamp;
publish không chấp nhận geometry đổi sau preview; import size ≤2 MiB và
transactional.

### Dữ liệu liên quan

`restricted_zones` với `MULTIPOLYGON`, spatial index, geometry hash/summary,
source/license/effective dates/lifecycle/version; audit log.

### Xử lý kỹ thuật

Admin forms/editor/import dialogs; backend geometry validator dùng MySQL
`ST_IsValid`/SRID; import/admin services với transaction.

### Trạng thái và trường hợp lỗi

Draft/active/archived, empty/invalid/too-complex geometry, import preview errors,
duplicate source version, optimistic/hash conflict và audit failure.

### Bằng chứng implementation

- Frontend: admin restricted-zone list/detail/form/editor.
- Backend: admin restricted-zone controller/service và restricted-zone module.
- Database: restricted-zone entity/migrations/spatial index.
- Tests/verifiers: admin UI, geometry/import/spatial/lifecycle tests; M12 verifier.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Dataset freshness phụ thuộc quy trình admin/import; không có external
restricted-zone provider tự đồng bộ được tìm thấy.

## F19 Quản trị Safety Rule

### Mục đích nghiệp vụ

Cho admin soạn, preview diff, publish và version hóa chính sách hard-rule/
penalty mà vẫn giữ analysis lịch sử giải thích được.

### Vai trò sử dụng

`ADMIN`.

### Điểm truy cập

`/admin/safety-rules`, detail; list/create/update/preview/publish/archive/version.

### Luồng nghiệp vụ chính

1. Tạo rule set draft và các rule có type/config/severity/action.
2. Preview validate cấu trúc, evidence requirements và diff.
3. Publish khóa version/hash/effective window.
4. Analysis mới resolve published set có hiệu lực.
5. Thay đổi tiếp theo dùng create-version; bản cũ có thể archive.

### Quy tắc nghiệp vụ

Chỉ draft editable; unique version; optimistic concurrency; effective window
hợp lệ; hard rule và non-blocking penalty tách riêng; evidence schema bắt buộc;
publish/archive/version có required audit.

### Dữ liệu liên quan

`safety_rule_sets` 1-N `safety_rules`; analysis giữ FK/hash/resolvedAt; rule
results/evaluations/penalties lưu output.

### Xử lý kỹ thuật

Admin rule form/list/detail/preview; draft validator, resolver, hard-rule và
scoring services.

### Trạng thái và trường hợp lỗi

Draft/published/archived, invalid config/evidence/effective dates, version
conflict, read-only published/history.

### Bằng chứng implementation

- Frontend: admin safety-rule pages/form.
- Backend: admin safety-rule controller/service, `modules/safety-rules`.
- Tests/verifiers: admin rule UI/lifecycle/diff/evaluator/scoring tests; M12.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Rule correctness vẫn phụ thuộc nội dung policy do admin publish; validation chỉ
bảo đảm schema/evidence/lifecycle.

## F20 Audit log

### Mục đích nghiệp vụ

Tạo lịch sử append-only về actor, target, before/after, changed fields và request
context cho các mutation quản trị nhạy cảm.

### Vai trò sử dụng

`ADMIN` đọc; backend ghi.

### Điểm truy cập

`/admin/audit`, detail; `GET /admin/audit`, options, detail.

### Luồng nghiệp vụ chính

1. Sensitive action decorator/guard thiết lập yêu cầu audit.
2. Service tạo safe snapshots trước/sau và ghi success/failure metadata.
3. Với mutation bắt buộc, business change và audit cùng transaction.
4. Admin filter theo actor/action/entity/result/date và xem redacted diff.

### Quy tắc nghiệp vụ

Append-only, không có update/delete API; snapshot loại/redact sensitive keys và
giới hạn size; actor lấy từ principal, không từ body; correlation/request ID
được giữ; required audit failure làm mutation fail.

### Dữ liệu liên quan

`audit_logs`: actor role/status/identifier, action, entity/parent, JSON snapshots,
changed fields, request context, result/failure.

### Xử lý kỹ thuật

Audit service/decorator/guard/read safety; Admin list/detail UI.

### Trạng thái và trường hợp lỗi

Loading/empty/error/retry, redacted/oversized fields, audit write failure và
forbidden non-admin.

### Bằng chứng implementation

- Frontend: admin audit list/detail.
- Backend: `modules/audit/*`.
- Database: audit entity/migration.
- Tests/verifiers: audit service/read/safety/admin UI and M12 verifier.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Retention/export của audit log không được triển khai thành tính năng riêng.

## F21 Provider status và operations

### Mục đích nghiệp vụ

Cho admin biết API/MySQL/Redis/object storage/scanner/provider/queue có hoạt động,
backlog/error/DLQ nào cần xử lý và liên kết tới runbook.

### Vai trò sử dụng

`ADMIN`.

### Điểm truy cập

`/admin` provider-status UI; `GET /admin/provider-status`,
`GET /admin/operations`; health `/health`, `/health/live`, `/health/ready`.

### Luồng nghiệp vụ chính

1. Provider-status chạy bounded health checks và cache 10 giây.
2. Operations tổng hợp readiness, ba queue, metrics, recent error groups,
   alerts và DLQ.
3. Backlog threshold mở/resolve operational alert.
4. Admin có thể force refresh read-only snapshot.

### Quy tắc nghiệp vụ

Không trả credentials; only ADMIN; status `UP/DEGRADED/DOWN/UNKNOWN`; health
check có timeout; queue unavailable không làm endpoint crash; rate-limit/
structured correlation giữ nguyên.

### Dữ liệu liên quan

Provider snapshots và Redis/BullMQ; operational metrics, errors và alerts chủ
yếu in-memory; DLQ dùng Redis.

### Xử lý kỹ thuật

Health indicators, provider/operations services/controllers, structured logger,
metrics/error tracker/alert/DLQ services.

### Trạng thái và trường hợp lỗi

Dependency down/degraded/unknown, queue backlog/down, stale provider, scanner
unconfigured, error group và dead letter.

### Bằng chứng implementation

- Frontend: `admin-provider-status-page.tsx`; `/admin` route.
- Backend: admin provider/operations services, health and common operations.
- Tests/verifiers: health/provider/operations tests; M14 operations verifier.

### Mức độ hoàn thiện

**Triển khai một phần.** Provider status có UI; operations endpoint tổng hợp
metrics/errors/DLQ nhưng không tìm thấy UI chuyên biệt hiển thị toàn bộ response.

### Khoảng trống hoặc rủi ro

Metrics/error groups/alerts in-memory mất khi API restart; không có replay DLQ
admin action trong controller được khảo sát.

## 12. Restricted-zone geometry editor

## F22 MapLibre/Terra Draw geometry editor

### Mục đích nghiệp vụ

Cho admin tạo và hiệu chỉnh geometry phức tạp bằng bản đồ hoặc GeoJSON, giữ
Polygon/MultiPolygon/holes chính xác trước khi preview/publish.

### Vai trò sử dụng

`ADMIN`.

### Điểm truy cập

Restricted-zone create/edit/detail; editor, toolbar, coordinate list và inspector.

### Luồng nghiệp vụ chính

1. Client-only chunk tải MapLibre và Terra Draw, khởi tạo geometry draft.
2. Admin pan, draw polygon, add polygon, select/edit/drag vertex hoặc polygon,
   kéo midpoint để thêm vertex và xóa vertex.
3. Reducer commit snapshot vào history tối đa 50, hỗ trợ undo/redo và keyboard.
4. Inspector/coordinate list cho chỉnh tọa độ; GeoJSON import thay draft sau
   parse/validation.
5. Realtime validation báo bounds/ring/holes/complexity; parent giữ dirty state.
6. Đóng dialog có unsaved changes yêu cầu xác nhận; backend preview vẫn là kiểm
   tra authoritative.

### Quy tắc nghiệp vụ

Ring phải đóng và có ít nhất ba vertex riêng biệt; giữ holes khi edit; không
cho delete làm polygon invalid; MultiPolygon không bị flatten; geometry input
không tự publish; map failure không làm mất form draft.

### Dữ liệu liên quan

Frontend editable GeoJSON; backend normalized `MultiPolygon`, geometry
hash/summary và row version.

### Xử lý kỹ thuật

`dynamic(..., { ssr:false })`, Map chunk error boundary, Terra Draw polygon/
select/static modes, reducer/fingerprint, map/source lifecycle cleanup.

### Trạng thái và trường hợp lỗi

Chunk/map loading, map initialization/retry, empty geometry, invalid coordinate/
ring/hole/complexity, import error, dirty close confirmation và read-only map.

### Bằng chứng implementation

- Frontend: `restricted-zone-map-editor.tsx`,
  `restricted-zone-map-canvas.tsx`, `geometry-editor/*`,
  `lazy-restricted-zone-map-canvas.tsx`.
- Backend: restricted-zone geometry validator/normalizer.
- Tests/verifiers: four restricted-zone/geometry component suites và
  `verify-restricted-zone-geometry-editor.mjs`.

### Mức độ hoàn thiện

**Đã triển khai nhưng validation runtime chưa được xác nhận.** Source và test
có đủ action chính; khảo sát chưa có browser automation chứng minh thao tác
MapLibre/Terra Draw thật ở HEAD.

### Khoảng trống hoặc rủi ro

Không có Playwright canvas interaction test; static/jsdom tests khó bao phủ WebGL,
pointer drag, remount và style-load timing trong Chrome thật.

## 13. Các chức năng backend và background processing

### Analysis worker

Pipeline thực tế:

```text
claim RUNNING
→ route preparation
→ restricted-zone analysis
→ weather collection/evaluation
→ terrain collection/evaluation
→ battery estimation
→ hard-rule evaluation
→ safety scoring
→ finalizing
→ COMPLETED/FAILED
```

Worker kiểm job ID, owner, input hash và segment count; job terminal là
idempotent no-op; bounded retry/timeout và DLQ có correlation ID.

### Flight-log scan worker

Source file được claim bằng revision/state, đọc từ quarantine, scan qua scanner
contract, rồi chuyển `CLEAN`, `INFECTED` hoặc retry/failure. Chỉ file clean mới
được trust/enqueue processing. Security event lưu provenance; cleanup xóa object
quarantine hết retention theo batch.

### Flight-log processing worker

Worker chỉ xử lý trusted/clean source đúng revision, đọc object có expected size,
parse/normalize CSV, persist samples, actual summary và prediction metrics trong
transaction. Failure/retry không xác nhận log và không để metric chất lượng cao
giả.

### Rate limit, observability và security baseline

- Auth endpoints có policy riêng cho register/login/refresh/change-password.
- Security rate limit áp dụng analysis create/retry/auxiliary và uploads.
- Redis store dùng trusted socket IP; `trust proxy` chỉ bật theo số hops cấu hình.
- Correlation middleware, security headers, structured logger và API error
  envelope được đăng ký toàn cục.
- Logger/error responses không được phép chứa password, token, authorization hay
  secret; M14 có static/runtime verifier cho baseline này.

### Health, provider resilience và persistence

- Readiness kiểm MySQL/Redis với timeout; liveness chỉ xác nhận process.
- Weather/elevation dùng provider registry, total budget, exponential bounded
  retry và concurrency controls.
- TypeORM `synchronize` tắt; 33 forward migrations là cơ chế schema duy nhất.
- Runtime và CLI cùng dùng database config/environment; production paths hỗ trợ
  JS build.

## F23 Shared UI, accessibility và responsive behavior

### Mục đích nghiệp vụ

Giữ mọi workflow có thể sử dụng bằng bàn phím, mobile và zoom, đồng thời hiển
thị status/error bằng text/icon chứ không chỉ màu.

### Vai trò sử dụng

Public, `USER`, `ADMIN`.

### Điểm truy cập

Toàn bộ web; shared dialogs, alert dialogs, Sheet, upload, badges, shells,
loading/error components và top loader.

### Luồng nghiệp vụ chính

1. Shared viewport shell khóa body và chỉ cho `<main>` scroll.
2. Mobile sidebar dùng focus-managed Sheet.
3. Forms liên kết label/error/summary; dialogs quản lý focus và destructive
   confirmation.
4. Status badges dùng semantic presentation; upload có selected-file summary.
5. Reduced motion media query tắt/giảm animation; map có loading/error fallback.

### Quy tắc nghiệp vụ

Touch target tối thiểu, keyboard/focus visible, heading/table/dialog semantics,
không dùng màu là tín hiệu duy nhất, không flash auth content, responsive không
thay đổi quyền.

### Dữ liệu liên quan

Không có bảng; dùng component props, auth/query state và design tokens.

### Xử lý kỹ thuật

Tailwind/shadcn-Radix primitives, `ViewportShell`, status presentation maps,
motion CSS, shared upload/map boundaries.

### Trạng thái và trường hợp lỗi

Loading skeleton, empty, validation summary, retryable error, dialog close,
reduced motion, mobile drawer và map chunk failure.

### Bằng chứng implementation

- Frontend: `components/shared`, `components/ui`, `components/status`,
  `app/globals.css`.
- Tests/verifiers: UI/dialog/upload/status/motion/accessibility/layout tests và
  web verifier scripts.

### Mức độ hoàn thiện

**Hoàn chỉnh và có test.**

### Khoảng trống hoặc rủi ro

Static/jsdom accessibility checks không thay thế manual screen-reader, 200% zoom
và real-device validation của M15.

## 14. State machines

Các transition dưới đây chỉ ghi những gì được thể hiện trong entity/service/
policy; không suy diễn transition từ enum.

| Domain             | Trạng thái hiện tại                                  | Có thể chuyển tới                                 | Điều kiện chính                                              | Tác động                                    |
| ------------------ | ---------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------- |
| User               | `ACTIVE`                                             | `LOCKED`, `ARCHIVED`                              | Không self-action; giữ active admin cuối; expected timestamp | Revoke sessions; audit                      |
| User               | `LOCKED`                                             | `ACTIVE`, `ARCHIVED`                              | Admin khác, không archived, expected timestamp               | Unlock hoặc archive; audit                  |
| User               | `ARCHIVED`                                           | Không có transition                               | Terminal trong service hiện tại                              | Không authenticate/restore                  |
| Drone model        | `DRAFT`                                              | `ACTIVE`, `ARCHIVED`                              | Draft valid, expected timestamp                              | Publish hoặc archive; audit                 |
| Drone model        | `ACTIVE`                                             | `ARCHIVED`; draft mới qua version                 | Không sửa trực tiếp                                          | Archive hoặc copy version; audit            |
| Drone model        | `ARCHIVED`                                           | Draft mới qua version                             | Source tồn tại                                               | Tạo version mới; bản cũ giữ nguyên          |
| User drone         | `ACTIVE`                                             | `ARCHIVED`                                        | Owned record                                                 | Không còn chọn cho plan mới                 |
| User drone         | `ARCHIVED`                                           | Không có                                          | Archive soft-delete                                          | Lịch sử giữ nguyên                          |
| Battery            | `ACTIVE`                                             | `ARCHIVED`                                        | Owned battery/drone                                          | Không còn chọn cho plan mới                 |
| Battery            | `ARCHIVED`                                           | Không có                                          | Archive soft-delete                                          | Lịch sử giữ nguyên                          |
| Flight plan        | `DRAFT`                                              | `ANALYZING`, `CANCELLED`                          | Route/dependency hợp lệ khi analyze                          | Snapshot/job hoặc cancel                    |
| Flight plan        | `ANALYZING`                                          | `DRAFT`, `ANALYZED`, `ANALYSIS_FAILED`            | Input change; worker success/fail                            | Analysis outdated/complete/fail             |
| Flight plan        | `ANALYZED`                                           | `DRAFT`, `READY`, `CANCELLED`                     | Input change; READY policy; cancel                           | Clear provenance hoặc lock READY provenance |
| Flight plan        | `ANALYSIS_FAILED`                                    | `DRAFT`, `CANCELLED`                              | Edit/retry preparation hoặc cancel                           | Cho phép sửa/phân tích lại                  |
| Flight plan        | `READY`                                              | `DRAFT`, `COMPLETED`, `CANCELLED`                 | Input change hoặc explicit lifecycle                         | READY không bất biến nếu input đổi          |
| Flight plan        | `COMPLETED`, `CANCELLED`                             | Không có                                          | Terminal transition service                                  | Chỉ giữ lịch sử/archive                     |
| Flight analysis    | `QUEUED`                                             | `RUNNING`, `FAILED`                               | Worker claim hoặc terminal enqueue/lifecycle error           | Set start/failure                           |
| Flight analysis    | `RUNNING`                                            | `COMPLETED`, `FAILED`                             | Pipeline success hoặc final failure                          | Plan sang analyzed/failed                   |
| Flight analysis    | `COMPLETED`, `FAILED`                                | Không đổi; retry tạo row mới                      | Retry policy                                                 | Không mutate result lịch sử                 |
| Restricted zone    | `DRAFT`                                              | `ACTIVE`, `ARCHIVED`                              | Geometry/source/effective data valid; conflict checks        | Publish/archive và audit                    |
| Restricted zone    | `ACTIVE`                                             | `ARCHIVED`; draft mới qua version                 | Expected timestamp/hash                                      | Bản active không edit                       |
| Restricted zone    | `ARCHIVED`                                           | Draft mới qua version                             | Source version hợp lệ                                        | Không restore trực tiếp                     |
| Safety rule set    | `DRAFT`                                              | `PUBLISHED`, `ARCHIVED`                           | Draft/evidence/effective window valid                        | Hash/version cố định                        |
| Safety rule set    | `PUBLISHED`                                          | `ARCHIVED`; draft mới qua version                 | Conflict checks                                              | Analysis cũ giữ rule provenance             |
| Safety rule set    | `ARCHIVED`                                           | Draft mới qua version                             | Source tồn tại                                               | Không sửa/restore trực tiếp                 |
| Flight log quality | `INCOMPLETE`                                         | `CONFIRMED`, `INVALID`                            | Confirmation prerequisites hoặc user invalidation            | Toggle metric eligibility                   |
| Flight log quality | `CONFIRMED`                                          | `INVALID`; manual update về `INCOMPLETE`          | User action/update                                           | Metrics ineligible khi thay đổi             |
| Flight log quality | `INVALID`                                            | Không confirm                                     | Explicit terminal quality choice                             | Metrics không eligible                      |
| Source storage     | `PENDING`                                            | `STORED`, `QUARANTINED`, `REJECTED`, `ORPHANED`   | Object write/DB commit/cleanup outcome                       | Theo dõi object provenance                  |
| Source storage     | `QUARANTINED`                                        | `TRUSTED`, `REJECTED`                             | Scan clean hoặc infected/failure policy                      | Cho phép/chặn processing                    |
| Malware scan       | `QUARANTINED`                                        | `SCAN_QUEUED`                                     | Upload committed và enqueue                                  | Tạo scan job                                |
| Malware scan       | `SCAN_QUEUED`                                        | `SCANNING`                                        | Worker claim đúng revision                                   | Lock processing                             |
| Malware scan       | `SCANNING`                                           | `CLEAN`, `INFECTED`, `SCAN_QUEUED`, `SCAN_FAILED` | Scanner result/retry budget                                  | Trust, reject hoặc retry/fail               |
| Malware scan       | `LEGACY_TRUSTED`, `CLEAN`, `INFECTED`, `SCAN_FAILED` | Không trong normal flow                           | Terminal                                                     | Retention/processing policy                 |
| Log processing     | `VALIDATED`                                          | `QUEUED`, `ENQUEUE_FAILED`                        | Clean/trusted source và enqueue                              | Tạo job hoặc ghi failure                    |
| Log processing     | `QUEUED`                                             | `PROCESSING`                                      | Worker claim đúng revision                                   | Bắt đầu parse                               |
| Log processing     | `PROCESSING`                                         | `COMPLETED`, `QUEUED`, `FAILED`                   | Persist success/retry/final fail                             | Samples/metrics hoặc error                  |

`DroneModelStatus.INACTIVE` có trong enum/schema nhưng không có transition admin
được tìm thấy. Prediction metric cũng có trạng thái/presence fields nhưng không
phải aggregate state machine độc lập; eligibility đi theo quality của flight log.

## 15. Frontend route matrix

| Route                          | Vai trò           | Trang/chức năng                      | API chính                                | Trạng thái    |
| ------------------------------ | ----------------- | ------------------------------------ | ---------------------------------------- | ------------- |
| `/`                            | Public            | Landing, disclaimer, CTA             | Không                                    | Đã triển khai |
| `/login`                       | Public            | Đăng nhập, returnTo/session messages | `/auth/login`, `/auth/me`                | Đã triển khai |
| `/register`                    | Public            | Đăng ký                              | `/auth/register`                         | Đã triển khai |
| `/dashboard`                   | USER, ADMIN       | Summary, alert, recent plans/drones  | `/dashboard`                             | Đã triển khai |
| `/drones`                      | USER, ADMIN       | Drone/battery management             | `/drone-models`, `/drones`, `/batteries` | Đã triển khai |
| `/settings/security`           | USER, ADMIN       | Đổi password                         | `/auth/change-password`                  | Đã triển khai |
| `/flight-plans`                | USER, ADMIN       | List/search/filter/page/actions      | `/flight-plans`                          | Đã triển khai |
| `/flight-plans/new`            | USER, ADMIN       | Wizard create                        | Flight-plan CRUD                         | Đã triển khai |
| `/flight-plans/[id]`           | USER, ADMIN/owner | Edit route, analysis panels          | Plan/analysis endpoints                  | Đã triển khai |
| `/flight-plans/[id]/report`    | USER, ADMIN/owner | Safety report/print                  | `/flight-plans/:id/report`               | Đã triển khai |
| `/flight-logs`                 | USER, ADMIN       | List/manual/CSV import               | `/flight-logs`                           | Đã triển khai |
| `/flight-logs/[id]`            | USER, ADMIN/owner | Detail/review/metrics                | `/flight-logs/:id`                       | Đã triển khai |
| `/forbidden`                   | Authenticated     | 403 state                            | Không                                    | Đã triển khai |
| `/admin`                       | ADMIN             | Provider status overview             | `/admin/provider-status`                 | Đã triển khai |
| `/admin/users`                 | ADMIN             | User list/actions                    | `/admin/users`                           | Đã triển khai |
| `/admin/users/[id]`            | ADMIN             | User detail/actions                  | `/admin/users/:id`                       | Đã triển khai |
| `/admin/drone-models`          | ADMIN             | Catalog list/create                  | `/admin/drone-models`                    | Đã triển khai |
| `/admin/drone-models/[id]`     | ADMIN             | Detail/edit/lifecycle                | `/admin/drone-models/:id`                | Đã triển khai |
| `/admin/restricted-zones`      | ADMIN             | List/create/import                   | `/admin/restricted-zones`                | Đã triển khai |
| `/admin/restricted-zones/[id]` | ADMIN             | Detail/editor/lifecycle              | `/admin/restricted-zones/:id`            | Đã triển khai |
| `/admin/safety-rules`          | ADMIN             | Rule-set list/create                 | `/admin/safety-rules`                    | Đã triển khai |
| `/admin/safety-rules/[id]`     | ADMIN             | Detail/preview/lifecycle             | `/admin/safety-rules/:id`                | Đã triển khai |
| `/admin/audit`                 | ADMIN             | Audit list/filter                    | `/admin/audit`                           | Đã triển khai |
| `/admin/audit/[id]`            | ADMIN             | Redacted before/after detail         | `/admin/audit/:id`                       | Đã triển khai |
| Next 404/error/global-error    | Public/auth       | Recovery states                      | Không                                    | Đã triển khai |

Không tìm thấy route profile edit, operations detail, drone detail riêng hoặc
battery detail riêng. Chúng không được ghi là route đã có.

## 16. API endpoint matrix

| Method              | Endpoint                                    | Auth/role               | Nghiệp vụ                        | Service chính             | Trạng thái    |
| ------------------- | ------------------------------------------- | ----------------------- | -------------------------------- | ------------------------- | ------------- |
| POST                | `/auth/register`                            | Public + rate limit     | Tạo user                         | `AuthService`             | Đã triển khai |
| POST                | `/auth/login`                               | Public + rate limit     | Cấp session/token                | `AuthService`             | Đã triển khai |
| POST                | `/auth/refresh`                             | Public + rate limit     | Rotate refresh                   | `RefreshSessionService`   | Đã triển khai |
| POST                | `/auth/logout`                              | Auth, allow revoked     | Revoke current session           | `RefreshSessionService`   | Đã triển khai |
| GET/PATCH           | `/auth/me`                                  | Auth                    | Đọc/cập nhật display name        | `AuthService`             | Đã triển khai |
| POST                | `/auth/change-password`                     | Auth + rate limit       | Đổi password/revoke all          | `RefreshSessionService`   | Đã triển khai |
| GET                 | `/dashboard`                                | Auth                    | Owned dashboard aggregate        | `DashboardService`        | Đã triển khai |
| GET                 | `/drone-models`                             | Auth                    | Catalog active                   | Drone catalog service     | Đã triển khai |
| CRUD                | `/drones`, `/drones/:id`                    | Auth/owner              | User drone                       | `UserDronesService`       | Đã triển khai |
| POST                | `/drones/:id/batteries`                     | Auth/owner              | Gắn battery                      | `BatteriesService`        | Đã triển khai |
| GET/PATCH/DELETE    | `/batteries`, `/batteries/:id`              | Auth/owner              | Battery list/detail/edit/archive | `BatteriesService`        | Đã triển khai |
| POST/GET            | `/flight-plans`                             | Auth/owner scope        | Create/list                      | `FlightPlansService`      | Đã triển khai |
| GET/PATCH/DELETE    | `/flight-plans/:id`                         | Auth/owner              | Detail/edit/archive              | `FlightPlansService`      | Đã triển khai |
| PUT                 | `/flight-plans/:id/waypoints`               | Auth/owner              | Replace route/version            | `FlightPlansService`      | Đã triển khai |
| POST                | `/flight-plans/:id/clone`                   | Auth/owner              | Clone draft                      | `FlightPlansService`      | Đã triển khai |
| GET                 | `/flight-plans/:id/route-calculation`       | Auth/owner + rate limit | Distance/time/timeline           | Route calculation         | Đã triển khai |
| POST                | `/flight-plans/:id/analyses`                | Auth/owner + rate limit | Snapshot/enqueue                 | Submission service        | Đã triển khai |
| GET                 | `/analyses/:id`                             | Auth/owner              | Analysis state/detail            | Read service              | Đã triển khai |
| GET                 | `/analyses/:id/restricted-zones`            | Auth/owner              | Spatial findings                 | Restricted-zone read      | Đã triển khai |
| GET                 | `/analyses/:id/weather`                     | Auth/owner              | Weather result                   | Weather read              | Đã triển khai |
| GET                 | `/analyses/:id/terrain`                     | Auth/owner              | Terrain result                   | Terrain read              | Đã triển khai |
| GET                 | `/analyses/:id/battery`                     | Auth/owner              | Battery estimate                 | Battery read              | Đã triển khai |
| POST                | `/analyses/:id/retry`                       | Auth/owner + rate limit | Retry failed analysis            | Submission service        | Đã triển khai |
| POST                | `/analyses/:id/weather/refresh`             | Auth/owner + rate limit | New run bypass cache             | Submission service        | Đã triển khai |
| GET SSE             | `/analyses/:id/events`                      | Auth/owner + rate limit | Progress events                  | Events service            | Đã triển khai |
| GET                 | `/flight-plans/:id/report`                  | Auth/owner              | Safety report                    | Report service            | Đã triển khai |
| POST                | `/flight-plans/:id/ready`                   | Auth/owner              | READY transition                 | Ready eligibility/service | Đã triển khai |
| POST/GET            | `/flight-logs`                              | Auth/owner scope        | Manual create/list               | `FlightLogsService`       | Đã triển khai |
| POST                | `/flight-logs/upload`                       | Auth/owner + rate limit | Quarantine CSV                   | CSV upload/scan queue     | Đã triển khai |
| GET                 | `/flight-logs/csv-template`, `/csv-schema`  | Public                  | CSV contract                     | Controller/config         | Đã triển khai |
| GET/PATCH           | `/flight-logs/:id`                          | Auth/owner              | Detail/update manual             | `FlightLogsService`       | Đã triển khai |
| POST                | `/flight-logs/:id/confirm`, `/mark-invalid` | Auth/owner              | Quality governance               | `FlightLogsService`       | Đã triển khai |
| GET                 | `/admin/me`                                 | ADMIN                   | Admin identity probe             | Admin controller          | Đã triển khai |
| GET/actions         | `/admin/users...`                           | ADMIN                   | User list/detail/status          | Admin management          | Đã triển khai |
| CRUD/actions        | `/admin/drone-models...`                    | ADMIN                   | Catalog lifecycle/version        | Admin management          | Đã triển khai |
| CRUD/actions/import | `/admin/restricted-zones...`                | ADMIN                   | Spatial data lifecycle           | Admin restricted zones    | Đã triển khai |
| CRUD/actions        | `/admin/safety-rules...`                    | ADMIN                   | Rule-set lifecycle               | Admin safety rules        | Đã triển khai |
| GET                 | `/admin/audit`, `/options`, `/:id`          | ADMIN                   | Audit read                       | Audit read service        | Đã triển khai |
| GET                 | `/admin/provider-status`                    | ADMIN                   | Dependency/provider status       | Provider status service   | Đã triển khai |
| GET                 | `/admin/operations`                         | ADMIN                   | Queue/metrics/errors/DLQ         | Operations service        | Đã triển khai |
| GET                 | `/health`, `/health/live`, `/health/ready`  | Public                  | Health probes                    | Health service            | Đã triển khai |

Tất cả API business mặc định đi qua global auth guard; “Auth/owner” trong bảng
nghĩa là controller xác thực principal và service thêm ownership predicate.

## 17. Database/domain relationship

### Bản đồ quan hệ

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKEN_SESSIONS : has
    USERS ||--o{ USER_DRONES : owns
    DRONE_MODELS ||--o{ USER_DRONES : configures
    USER_DRONES ||--o{ BATTERIES : has
    USERS ||--o{ FLIGHT_PLANS : owns
    USER_DRONES ||--o{ FLIGHT_PLANS : selected
    BATTERIES ||--o{ FLIGHT_PLANS : selected
    FLIGHT_PLANS ||--o{ WAYPOINTS : contains
    FLIGHT_PLANS ||--o{ FLIGHT_ANALYSES : analyzed
    FLIGHT_ANALYSES ||--o{ ANALYSIS_SEGMENTS : snapshots
    FLIGHT_ANALYSES ||--o{ RISK_FINDINGS : produces
    FLIGHT_ANALYSES ||--o{ ANALYSIS_PROVIDER_SNAPSHOTS : records
    FLIGHT_ANALYSES ||--o{ ANALYSIS_WEATHER_SNAPSHOTS : records
    FLIGHT_ANALYSES ||--o{ ANALYSIS_TERRAIN_SAMPLES : records
    FLIGHT_ANALYSES ||--|| ANALYSIS_BATTERY_ESTIMATES : predicts
    FLIGHT_ANALYSES ||--o{ ANALYSIS_BATTERY_TIMELINE_POINTS : charts
    SAFETY_RULE_SETS ||--o{ SAFETY_RULES : contains
    SAFETY_RULE_SETS ||--o{ FLIGHT_ANALYSES : governs
    FLIGHT_ANALYSES ||--|| ANALYSIS_SAFETY_EVALUATIONS : evaluates
    FLIGHT_ANALYSES ||--o{ ANALYSIS_RULE_RESULTS : evaluates
    FLIGHT_ANALYSES ||--o{ ANALYSIS_SAFETY_PENALTIES : scores
    RESTRICTED_ZONES ||--o{ RISK_FINDINGS : explains
    USERS ||--o{ FLIGHT_LOGS : owns
    FLIGHT_PLANS ||--o{ FLIGHT_LOGS : compares
    FLIGHT_ANALYSES ||--o{ FLIGHT_LOGS : references
    FLIGHT_LOGS ||--o{ FLIGHT_LOG_SOURCE_FILES : sources
    FLIGHT_LOGS ||--o{ FLIGHT_LOG_PROCESSING_RUNS : processes
    FLIGHT_LOGS ||--o{ FLIGHT_LOG_SAMPLES : contains
    FLIGHT_LOGS ||--o{ PREDICTION_METRICS : compares
    USERS ||--o{ AUDIT_LOGS : acts
```

### 28 bảng/entity hiện hành

| Nhóm        | Bảng                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity    | `users`, `refresh_token_sessions`                                                                                                                |
| Drone       | `drone_models`, `user_drones`, `batteries`                                                                                                       |
| Planning    | `flight_plans`, `waypoints`                                                                                                                      |
| Analysis    | `flight_analyses`, `analysis_segments`, `risk_findings`, `analysis_provider_snapshots`, `analysis_weather_snapshots`, `analysis_terrain_samples` |
| Battery     | `analysis_battery_estimates`, `analysis_battery_timeline_points`                                                                                 |
| Safety      | `safety_rule_sets`, `safety_rules`, `analysis_rule_results`, `analysis_safety_evaluations`, `analysis_safety_penalties`                          |
| Airspace    | `restricted_zones`                                                                                                                               |
| Flight logs | `flight_logs`, `flight_log_source_files`, `flight_log_security_events`, `flight_log_processing_runs`, `flight_log_samples`, `prediction_metrics` |
| Audit       | `audit_logs`                                                                                                                                     |

### Thiết kế đáng chú ý

- PK nhất quán `BIGINT UNSIGNED AUTO_INCREMENT`; TypeScript biểu diễn ID bằng
  string để tránh mất precision.
- MySQL `utf8mb4`, InnoDB, datetime precision 3; JSON thay cho JSONB/array.
- Soft archive dùng status và/hoặc `archived_at`; historical/report references
  dùng `RESTRICT` thay vì cascade delete.
- Waypoint/terrain dùng `POINT`, plan route dùng `LINESTRING`, restricted zone
  dùng `MULTIPOLYGON`, tất cả SRID 4326 và axis order long-lat.
- Composite/unique/spatial indexes bao phủ owner/status/scheduledAt, analysis
  lookup, source version, queue-related state và geometry.
- 33 forward migrations từ foundation/identity đến admin, performance indexes,
  quarantine và geometry-summary backfill; `synchronize: false`.

## 18. Test và validation coverage

### Coverage theo lớp

| Lớp                       | Bằng chứng trong repository                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| API unit/service          | Auth, ownership, state transitions, geometry, providers, formula, rules, logs, audit, operations |
| API integration/e2e-style | Controller/transaction/queue/SSE/READY/report/admin flows bằng Vitest                            |
| API runtime verifier      | 42 scripts gồm migrations, M3-M14, spatial benchmark, storage/provider/security                  |
| Web component             | Auth, shells, dashboard, drones, wizard/map/report, logs, Admin và shared UI                     |
| Web static verifier       | Language, motion, dialogs, uploads, badges, geometry editor                                      |
| CI quality                | format, lint, typecheck, all tests, production build                                             |
| CI migration              | MySQL 8.4 + Redis, migrate/show/check, spatial/schema/transaction/idempotency                    |

API có 103 file test và web có 57 file test theo inventory. Việc file test tồn
tại không tự chứng minh pass; kết quả command của lượt khảo sát nằm ở Appendix B.

### Khoảng coverage được xác nhận từ cấu trúc

- Auth: register/login/refresh/change-password/rate-limit/session invalidation.
- Ownership/RBAC: drones, plans, analyses, logs và Admin guards.
- Flight planning: CRUD, route version, waypoints, state machine, READY.
- Analysis: queue/lifecycle/idempotency/SSE, providers, confidence, scoring.
- Flight logs: CSV contract/upload/storage/scan/processing/metrics/governance.
- Admin: user/model/zone/rule/audit lifecycle và frontend states.
- UI: loading/empty/error/dialog/focus/status/upload/layout/responsive helpers.

### Khoảng chưa được M15 xác nhận

Không có Playwright dependency. `M15.3-M15.5` yêu cầu end-to-end xuyên toàn bộ
workflow vẫn unchecked; browser/WebGL/external provider/object storage/ClamAV
production-like acceptance chưa thể suy ra từ Vitest.

## 19. Sai lệch giữa tài liệu và source

| Nội dung               | Tài liệu nói gì                            | Source hiện tại                                                 | Kết luận                                           |
| ---------------------- | ------------------------------------------ | --------------------------------------------------------------- | -------------------------------------------------- |
| NestJS version         | Một số bối cảnh cũ nói NestJS 10           | Manifest dùng `@nestjs/* ^11.1.28`                              | Source/package là NestJS 11                        |
| Terrain                | Spec ghi MVP giới hạn/Giai đoạn 2 nâng cao | M8 có provider, sampling, persistence, UI/test                  | Phần terrain giới hạn đã được triển khai trong MVP |
| Profile                | Spec yêu cầu xem/cập nhật profile          | API GET/PATCH `/auth/me`; web chỉ dùng GET và security form     | Update profile thiếu UI                            |
| Report export          | Spec/UI nhắc report/print                  | `window.print()` có; không có PDF/export endpoint               | Chỉ print, không ghi là PDF export                 |
| Admin restore user     | Danh sách khảo sát yêu cầu kiểm nếu có     | Không có endpoint/action restore                                | Không được triển khai                              |
| Drone model `INACTIVE` | Enum/entity có state                       | Admin API/UI không có transition activate/deactivate riêng      | Enum rộng hơn lifecycle dùng thật                  |
| Dashboard recent logs  | Có thể kỳ vọng dashboard tổng quan         | Contract/service chỉ recent plans/drones/alerts                 | Không có recent logs                               |
| Operations UI          | M14 có operations endpoint/monitoring      | Provider status page có, full operations response không có page | Backend nhiều hơn frontend                         |
| OpenAPI                | M15.8 yêu cầu hoàn thiện OpenAPI           | Không thấy Swagger dependency/bootstrap/schema generation       | Chưa triển khai/hoàn tất                           |
| E2E browser            | M15 yêu cầu end-to-end                     | Vitest e2e-style/verifier; không có Playwright                  | Acceptance browser chưa có                         |
| Release status         | M0-M14 checked                             | M15.1-M15.10 đều unchecked                                      | Chưa thể coi là MVP release hoàn tất               |
| Runtime versions       | README/handoff có thể cũ theo thời điểm    | Package hiện tại Next 16.2.10, React 19.2.7, TypeORM 1.1.0      | Manifest là nguồn phiên bản                        |

## 20. Chức năng triển khai một phần hoặc chưa có

| Chức năng                                | Mức hiện tại                          | Bằng chứng thiếu                                       |
| ---------------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Chỉnh display name/profile               | Chỉ có backend                        | Không có web form/client mutation cho `PATCH /auth/me` |
| Full Admin operations console            | Backend + provider-status UI một phần | Không có route/page hiển thị metrics/errors/DLQ đầy đủ |
| PDF/downloadable safety report           | Không tìm thấy implementation         | Chỉ có `window.print()`                                |
| Restore archived user                    | Không tìm thấy implementation         | Không có controller/service/UI action                  |
| Drone model deactivate/reactivate        | Không tìm thấy workflow               | `INACTIVE` chỉ hiện trong enum/schema                  |
| Browser E2E acceptance                   | Chưa có                               | Không có Playwright; M15.3-M15.5 unchecked             |
| OpenAPI                                  | Chưa có/không xác định artifact       | M15.8 unchecked, không có Swagger tooling              |
| Release checklist/tag                    | Chỉ có task                           | M15.10 unchecked                                       |
| Phase 2 scenario comparison/optimization | Chỉ có spec/future scope              | Không có routes/modules; đúng giới hạn MVP             |
| Automatic model calibration              | Chủ động không triển khai             | Governance policy luôn trả `false`                     |

## 21. Rủi ro và khoảng trống có bằng chứng

1. **Release acceptance chưa hoàn thành:** toàn bộ M15 unchecked, gồm full test
   matrix, E2E, acceptance đối chiếu spec, OpenAPI và release tag.
2. **Browser/WebGL coverage:** geometry/route map có component tests nhưng không
   có browser automation cho MapLibre/Terra Draw, hydration và pointer behavior.
3. **Session token exposure:** access và refresh token lưu `sessionStorage`; XSS
   có thể đọc token dù source có CSP/security controls và secret scans.
4. **Operations state không bền:** metrics, recent runtime errors và alerts chủ
   yếu in-memory nên reset khi API restart.
5. **External data dependency:** weather/elevation có resilience và confidence,
   nhưng correctness/availability provider thật không do repository bảo đảm.
6. **Malware scanner dependency:** production upload chỉ tiến xa khi scanner
   configured/healthy; nếu không, object vẫn quarantine.
7. **Spatial dataset completeness:** restricted-zone analysis chỉ tốt bằng dữ
   liệu admin publish; không có automated authoritative feed.
8. **Contract duplication:** frontend types được mirror thủ công, không generate
   từ OpenAPI; drift chỉ được bắt qua tests/type review.
9. **Documentation encoding artifact:** khi đọc một số Markdown bằng PowerShell
   mặc định, nội dung tiếng Việt/embedded image có thể hiện mojibake hoặc payload
   lớn; source code/package/controller vẫn được dùng làm bằng chứng cuối.

## 22. Kết luận

SkyRoute hiện có implementation end-to-end cho chuỗi cốt lõi: xác thực → quản lý
drone/pin → tạo route → phân tích bất đồng bộ → hard-rule/score/report → READY,
và cho chuỗi flight-log CSV/manual → scan/process → prediction metrics. Admin có
đủ lifecycle cho user, drone model, restricted zone, safety rule và audit; biên
quyền chủ yếu nằm đúng ở backend.

Điểm quan trọng nhất về nghiệp vụ là `BLOCKED` độc lập với Safety score. READY
không chỉ dựa trên số điểm mà còn yêu cầu analysis latest/current, provider đủ
mới/coverage, confidence, rule provenance và upper battery reserve. Dữ liệu
publish/version được giữ để báo cáo lịch sử có thể giải thích.

Mức sẵn sàng kỹ thuật cao hơn trạng thái release: M0-M14 có source/test/verifier,
nhưng M15 chưa làm. Trước khi gọi đây là MVP release, cần thực hiện chính các
acceptance task đã có, đặc biệt browser E2E, MySQL/Redis/object-storage runtime,
provider fallback, OpenAPI/documentation và release checklist. Các chức năng
Phase 2 không nên được thêm để lấp khoảng trống này.

## Appendix A — File evidence map

### Quy tắc và kiến trúc

- `AGENTS.md`
- `docs/constitution.md`
- `docs/spec.md`
- `docs/plan.md`
- `docs/tasks.md`
- `PROJECT_CONTEXT_HANDOFF.md`
- `README.md`
- `.github/workflows/ci.yml`
- `package.json`, `apps/api/package.json`, `apps/web/package.json`
- `docker-compose.yml`

### API platform

- `apps/api/src/app.module.ts`, `bootstrap.ts`
- `apps/api/src/config/*`
- `apps/api/src/common/auth/*`, `common/http/*`, `common/logging/*`
- `apps/api/src/common/operations/*`, `common/rate-limit/*`
- `apps/api/src/database/data-source.ts`, `database.config.ts`
- `apps/api/src/database/migrations/*`

### API domain

- Identity: `modules/auth`, `modules/users`
- Drone: `modules/drone-catalog`, `modules/user-drones`
- Planning: `modules/flight-plans`
- Analysis: `modules/analyses`, `modules/weather`, `modules/terrain`,
  `modules/battery-estimation`
- Safety/airspace: `modules/safety-rules`, `modules/restricted-zones`
- Actual data: `modules/flight-logs`
- Admin/visibility: `modules/admin`, `modules/audit`, `modules/dashboard`,
  `modules/health`

### Frontend

- Routes: `apps/web/src/app`
- Platform UI: `components/shared`, `components/ui`, `components/status`
- Auth/navigation: `features/auth`, `features/navigation`
- Workspace: `features/dashboard`, `features/drones`, `features/flight-plans`,
  `features/flight-logs`
- Admin: `features/admin`
- Tests/verifiers: `apps/web/test`, `apps/web/scripts`

### Test và runtime evidence

- API tests: `apps/api/test`
- API seed/verifier/benchmark: `apps/api/scripts`
- Web tests: `apps/web/test`
- Web static/runtime verifier: `apps/web/scripts`
- CI quality/migration jobs: `.github/workflows/ci.yml`

## Appendix B — Command results

### Khảo sát Git ban đầu

| Command                       | Exit code | Kết quả              |
| ----------------------------- | --------: | -------------------- |
| `git status --short`          |         0 | Worktree sạch        |
| `git status --branch --short` |         0 | `main...origin/main` |
| `git diff`                    |         0 | Không có diff        |
| `git diff --cached`           |         0 | Không có staged diff |
| `git log -10 --oneline`       |         0 | HEAD `db852ec`       |

### Inventory/read-only commands

Các lệnh `rg --files`, `rg`, `Get-ChildItem` và `Get-Content` được dùng để lập
route/controller/entity/test/script matrices. Không có lệnh reset database,
volume, Redis, object storage, migration revert, commit, push hoặc tag.

### Validation sau khi tạo tài liệu

| Command                                                      | Exit code | Kết quả                                                         |
| ------------------------------------------------------------ | --------: | --------------------------------------------------------------- |
| `pnpm exec prettier --write PROJECT_FUNCTIONAL_INVENTORY.md` |         0 | Định dạng duy nhất file tài liệu mới                            |
| `pnpm format:check`                                          |         0 | Tất cả file khớp Prettier                                       |
| `pnpm lint`                                                  |         0 | ESLint pass, không warning                                      |
| `pnpm typecheck`                                             |         0 | API source/test/scripts và web pass                             |
| `pnpm test`                                                  |         0 | API: 100 files, 431 tests pass; web: 55 files, 247 tests pass   |
| `pnpm build`                                                 |         0 | Nest build và Next production build pass; 24 route được liệt kê |
| `git diff --check`                                           |         0 | Không có whitespace error                                       |

`pnpm test` mất khoảng 48 giây ở cấp workspace. Test phát cảnh báo không làm
fail: AWS SDK v3 thông báo các bản phát hành sau tuần đầu tháng 1/2027 sẽ yêu
cầu Node >=22; môi trường khảo sát đang dùng Node 20.19.4 theo CI hiện tại.

Không chạy migration check, MySQL spatial verifier, Redis/BullMQ runtime,
MinIO/ClamAV hoặc external provider thật trong lượt khảo sát vì các lệnh này cần
hạ tầng và có thể tạo dữ liệu. Production build đọc cấu hình web local hiện có
nhưng không in giá trị secret.

## Appendix C — Phase 4B Template Reviews

- Scope đã phê duyệt: optional public Review gắn unique vào Rating hiện có; Rating-only hợp lệ, Review không có score/user/version riêng.
- Eligibility/version dùng nguyên `FlightPlanTemplateRatingService`; confirmed badge derive exact reviewer/template/version từ Flight Plan provenance và Flight Log canonical.
- Schema mới chỉ gồm `flight_plan_template_reviews(id, rating_id, body, created_at, updated_at)` với FK cascade. Không moderation/report/helpful/media fields.
- API mới gồm public paginated/sorted Review list và own Review delete; PUT Rating được mở rộng bằng optional Review body để score/version/body nhất quán trong một transaction.
- Public payload không trả email, user/rating/version IDs, Flight Plan/Flight Log hoặc telemetry. `reviewCount` là aggregate riêng, không đồng nghĩa `ratingCount`.
- Frontend Template Detail sở hữu editor và Review list; cache public Review tách khỏi `myReview` auth-sensitive. Phase 4C moderation/report và Phase 5 recommendation tiếp tục deferred.
- Evidence M24: migration development đã chạy và không pending; runtime MySQL tạm cross-user/cascade/version/lifecycle/privacy cleanup PASS; full tests 625 API + 640 Web, focused verifier 55 API + 64 Web, lint/typecheck/format/build/HTTP runtime PASS. Browser QA không khả dụng; language/dialog global verifier còn đúng hai baseline ngoài phạm vi đã ghi trong Template Core.

## Appendix D — Phase 4C Template Report + Admin Moderation

- Report là tín hiệu authenticated, không tự hide/remove. Target chỉ gồm Template `PUBLISHED` và Review `VISIBLE` của user khác; generated nullable uniqueness guard cùng service transaction bảo đảm tối đa một report `OPEN` theo reporter/target, còn report đã đóng được giữ lịch sử và cho phép report lại.
- Template dùng `DRAFT|PUBLISHED|HIDDEN|ARCHIVED`; Review dùng `VISIBLE|HIDDEN|REMOVED`. Admin action là explicit, conflict-aware, transactional và bắt buộc ghi AuditLog. Hide/remove không xóa Rating, version, POI, media, saved/use provenance, Flight Plan, Flight Log hoặc historical metrics; `reviewCount` chỉ đếm Review `VISIBLE`.
- Public/owner/reviewer DTO không lộ reporter identity, report count/details hoặc moderator note. Admin queue/detail dùng allowlist tối thiểu, filter/pagination và target changed/unavailable context; reporter chỉ nhận kết quả create an toàn.
- Frontend thêm report dialog cho Template/Review và Admin moderation list/detail/actions trong existing shells. Taxonomy reason cố định, `OTHER` cần details, submit có pending lock, lỗi không hiển thị raw backend content và mutation invalidation được giới hạn theo Template/Admin query keys.
- Migration `AddFlightPlanTemplateModeration1784562000000` và `ExtendAuditForTemplateModeration1784563000000` đã chạy trên MySQL development; migration show/check xác nhận không pending. Runtime verifier M25 dùng database tạm và nhiều actor để kiểm tra duplicate/self-report, hide/restore, Review moderation, aggregate preservation, AuditLog và cleanup.
- Evidence M25: format check, lint, strict type-check, production build, 631 API tests, 642 Web tests và M25 verifier `13 API + runtime + 52 Web` PASS. HTTP smoke cho Template list, Admin moderation, API live/readiness trả `200`. Upload, visual-consistency và internal-code verifiers PASS.
- Browser runtime không có binding nên manual responsive/keyboard/visual QA không chạy. Language, motion, dialog và status-badge verifier còn fail tại các baseline ngoài Phase 4C đã ghi trong Template Core; các file bị báo không có diff từ M25. Appeals, notifications, automated/AI moderation, strikes và Phase 5 recommendation tiếp tục deferred.
