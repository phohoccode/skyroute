# SkyRoute Clean Code and Frontend Duplication Audit

## 1. Phạm vi

Audit này khảo sát toàn bộ `apps/web/src`, các test và verifier frontend, đồng thời
đối chiếu controller, service, DTO và hạ tầng dùng chung trong `apps/api/src`.
Trọng tâm là duplication có thể gây lệch hành vi, dependency sai chiều, source of
truth bị phân tán, component nhiều trách nhiệm và dead code.

Thay đổi `README.md` đã tồn tại trước audit được giữ nguyên và không thuộc phạm vi
refactor này. Audit không thay đổi nghiệp vụ, API contract, database, migration,
MapLibre, Terra Draw hoặc dependency của workspace.

## 2. Kiến trúc hiện tại

Luồng frontend chính:

```text
Next.js route
  -> feature page/component
  -> feature hook hoặc TanStack Query
  -> typed API function
  -> AuthProvider request boundary
  -> NestJS controller
  -> service/policy
  -> TypeORM repository/entity hoặc provider/queue
```

`apps/web/src/app` chủ yếu là route wrapper. UI primitive nằm trong
`components/ui`; application shell, skeleton, validation và map boundary nằm
trong `components/shared`; nghiệp vụ nằm trong `features`. Backend tổ chức theo
NestJS module, controller mỏng, service sở hữu transaction và policy nghiệp vụ.

## 3. Dependency boundaries

Hướng phụ thuộc frontend được chấp nhận:

```text
app -> features -> components/lib/content
feature composition -> public contract của feature sở hữu dữ liệu
```

| ID | Boundary | Bằng chứng | Kết quả |
| -- | -------- | ---------- | ------- |
| CC-001 | API feature dùng session request từ Auth boundary | Admin, Flight Plans, Flight Logs, Restricted Zones từng import type từ `features/drones/types.ts` | Đã chuyển contract về `features/auth/api/api-client.ts` |
| CC-002 | Hạ tầng map không thuộc một domain | Admin map từng import `flight-plans/components/maplibre-loader` | Đã chuyển loader sang `lib/map` |
| CC-003 | Application shared component phụ thuộc application concern | Query provider dùng error normalization; shells dùng Auth/Navigation | Giữ nguyên: đây không phải UI primitive và contract có chủ đích |
| CC-004 | Domain composition | Flight Plans dùng Drone/Battery; Flight Logs dùng Flight Plans; Admin publish làm mất hiệu lực public catalog | Giữ nguyên: dependency phản ánh workflow nghiệp vụ |

Không phát hiện `components/ui` import feature, circular barrel export hoặc
controller phụ thuộc HTTP response trong service.

## 4. Phương pháp tìm duplication

- Lập inventory 278 file web và 487 file API/source-test-script.
- Xếp hạng file theo số dòng và số `useEffect` như tín hiệu, không coi là luật.
- Quét component, hook, schema, formatter, query key, error mapper, JSON header,
  cross-feature import, `any`, double cast, non-null assertion và ESLint disable.
- Đọc source của các nhóm trông giống nhau trước khi quyết định hợp nhất.
- Đối chiếu route wiring, dynamic import và test trước khi xóa file.
- Dùng focused Vitest để chứng minh contract/cache/UI không đổi sau refactor.

Không cài clone detector mới. Kết luận không dựa riêng vào số dòng hoặc textual
similarity.

## 5. Duplicate component findings

| Nhóm | Component cũ | Component đích | Consumer | Quyết định | Lý do |
| ---- | ------------ | -------------- | -------- | ---------- | ----- |
| Confirmation | Các dialog archive/publish/revoke feature-local | `ConfirmationDialog` | Admin, plans, logs, drones | Đã dùng chung từ trước | Cùng modal, focus, pending và accessible contract; nội dung/action vẫn do feature sở hữu |
| Form validation | Wrapper `FieldError`/`FormError` mỏng | `FieldErrorMessage`, `FormLevelError`, `FormField` | Auth, drones, planner, logs, Admin | Giữ wrapper cục bộ | Wrapper chỉ thích nghi nullable contract; xóa tạo diff lớn nhưng không giảm lỗi nghiệp vụ |
| Admin list states | Loading/error/empty/pagination của các bảng Admin | `admin-ui.tsx` và shared skeleton | Users, models, zones, rules, audit | Đã dùng chung từ trước | Cùng semantics và responsive behavior trong Admin |
| Lazy map loading | `RouteMapLoading`, `RestrictedZoneMapLoading` | Không hợp nhất | Planner và geometry editor | Giữ riêng | Khác chiều cao, wrapper, fullscreen/mobile và fallback contract |
| Map canvas | `RouteMap`, `RestrictedZoneMapCanvas` | Không hợp nhất | Planner và Admin | Giữ riêng | Một bên chỉnh route/analysis; một bên chỉnh Polygon/MultiPolygon bằng Terra Draw |
| Status badge | Nhiều domain presentation map | `StatusBadge` primitive, presentation map riêng | Toàn frontend | Giữ presentation riêng | Cùng hình thức nhưng status có ý nghĩa nghiệp vụ khác nhau |

Không tạo universal page header, universal form hoặc universal map component.

## 6. Duplicate logic findings

| ID | File A | File B | Loại duplication | Xử lý |
| -- | ------ | ------ | ---------------- | ----- |
| CC-005 | Bốn feature API modules | `auth/api/api-client.ts` | JSON request header lặp | Dùng `JSON_REQUEST_HEADERS` tại API boundary |
| CC-006 | Hai form Flight Log và mapping dialog | `flight-plan-api.ts` | Cùng list filter/key nhưng ba literal cache key | Dùng `flightPlanSelectionFilter` và owner query-key factory |
| CC-007 | Report component | `flight-plan-api.ts` | Report query key tự nối ở hai nơi | Thêm `flightPlanQueryKeys.report` |
| CC-008 | Route editor | `analysis-api.ts` | Restricted-zone analysis key viết literal | Thêm `analysisQueryKeys.restrictedZones` |
| CC-009 | Admin model detail | `drone-api.ts` | Public model cache key viết literal | Dùng `droneQueryKeys.models` |
| CC-010 | Status badge implementation | Status badge system/test | Nhãn dài bị ép `nowrap` trái accessible overflow contract | Khôi phục `break-words` theo tài liệu và regression test |

Các thay đổi trên làm rõ feature sở hữu cache và tránh hai consumer gọi cùng dữ
liệu bằng key khác nhau. Endpoint, request body và invalidation behavior không đổi.

## 7. Duplicate schema/type/formatter

- `RequestWithSession` và `DashboardRequest` có cùng shape. Nguồn sự thật mới là
  `RequestWithSession` tại authenticated API boundary; hai khai báo domain-local
  đã được xóa.
- Zod schema create/edit trong từng domain đã được compose hoặc giữ feature-local.
  Không đưa DTO backend trực tiếp vào UI và không tạo package schema dùng chung.
- `formatUiDateTime` và `formatUiNumber` là formatter chung. Các wrapper ngày giờ
  feature-local chỉ khác fallback theo ngữ cảnh, nên được giữ.
- Backend có nhiều helper tên `formatDecimal`, nhưng Snapshot variant kiểm tra
  finite và ném domain exception, trong khi persistence variants định dạng scale
  đã validate. Hợp nhất lúc này sẽ làm mờ failure contract nên chưa thực hiện.

## 8. God components và god hooks

| File | Dấu hiệu | Đánh giá | Quyết định |
| ---- | -------- | -------- | ---------- |
| `route-editor.tsx` | 1.603 dòng, 15 effect, query/analysis/panel/waypoint orchestration | P1 | Deferred; cần tách query orchestration và waypoint inspector theo nhiều PR có browser regression |
| `route-map.tsx` | 1.542 dòng, 14 effect, MapLibre lifecycle và nhiều overlay | P1 | Deferred; effect chủ yếu quản lý hệ thống ngoài và cleanup, tách nóng có rủi ro WebGL |
| `drone-management-page.tsx` | 1.270 dòng, hai form, cards, detail và mutations | P2 | Deferred; candidate rõ là form/card modules, nhưng không cần đổi để sửa boundary hiện tại |
| `flight-log-list-page.tsx` | 1.064 dòng, manual form, CSV form và list | P2 | Deferred; nên tách theo workflow manual/upload/list trong refactor riêng |
| `flight-plan-wizard.tsx` | 1.048 dòng, hydrate/guard/save/route | P1 | Deferred do lịch sử regression submit/hydration/battery selection |
| `admin-safety-rule-form.tsx` | 996 dòng, schema-driven conditional editor | P2 | Deferred; evaluator UI có state contract riêng và test tập trung |

Không có hook chung nào vượt ngưỡng tương đương god hook. `useAnalysisProgress`
đóng gói một lifecycle SSE/polling phức tạp nhưng có contract và test độc lập.

## 9. React state/effect findings

- Map effects đồng bộ MapLibre/Terra Draw, event listener, marker/source, resize,
  viewport và có cleanup tương ứng. Không chuyển chúng thành render logic.
- Auth restore, SSE/polling, beforeunload, focus và timer là external effects hợp lệ.
- Wizard dùng React Hook Form làm nguồn sự thật cho draft; query data chỉ hydrate
  một lần theo plan identity. Không phát hiện bản sao toàn bộ query data trong state.
- `useDebouncedValue` và audit URL filters có set-state effect được cô lập và có
  test. ESLint disable hiện chỉ che một synchronous clear có chú thích; nên xem
  lại trong refactor search riêng, không sửa bằng workaround.
- Không phát hiện effect tự submit form trong luồng planner hiện tại.

## 10. Shared UI primitive findings

`Button`, `Dialog`, `AlertDialog`, `Sheet`, `Tabs`, `Card`, form controls và file
dropzone không chứa nghiệp vụ domain. Feature dùng primitive hoặc shared
application component cho dialog, status, upload và validation. Không phát hiện
Radix import trực tiếp bên ngoài `components/ui` theo architecture test hiện có.

`components/shared/app-shell.tsx` và `workspace-layout-client.tsx` có phụ thuộc
Auth/Navigation, nhưng đây là application shell chứ không phải primitive. Không
chuyển chúng vào UI layer.

## 11. Map component findings

MapLibre loader từng nằm sai trong Flight Plans dù được Admin sử dụng. Loader đã
được chuyển sang `lib/map/maplibre-loader.ts`; cả hai feature tiếp tục lazy-load
MapLibre và giữ mock test độc lập.

Không hợp nhất Route Map và Restricted Zone editor. Chúng chia sẻ thư viện và
loader, nhưng khác geometry, state model, controls, accessibility messaging,
responsive layout và ownership của side effect.

## 12. API/query findings

- Authenticated request type và JSON headers có một nguồn sự thật mới.
- Query key giờ thuộc module API sở hữu resource.
- Flight Log manual/upload/mapping dùng cùng Flight Plan list key và cache thay vì
  ba cache entry cho cùng request.
- Report, analysis restricted zones và public drone models không còn literal key
  tại consumer.
- Typed API client vẫn mirror contract thủ công; thiếu OpenAPI generation là rủi
  ro đã biết của M15, không mở rộng trong audit này.

## 13. Backend findings

Controller lớn nhất khoảng 181 dòng và chủ yếu parse DTO, principal và gọi
service. Business rules nằm trong service/policy. Các service lớn nhất là battery
estimation, Admin restricted zones, flight logs, snapshot và flight plans; đây là
candidate tách application operation/read model nhưng không có duplicate đủ an
toàn để sửa trong audit frontend-priority này.

Cross-module dependency phản ánh pipeline analysis và entity relationship. Admin
module phụ thuộc Audit, Restricted Zones, Safety Rules, Analyses, Health và Flight
Logs theo orchestration. Không thay đổi Nest module graph hoặc DTO.

## 14. Dead code

`apps/web/src/features/admin/components/admin-placeholder-page.tsx` không có
consumer trong source, test, route hoặc dynamic import. Tất cả route Admin hiện
dùng feature page thật, nên file đã được xóa.

Không xóa export khác chỉ dựa vào tìm kiếm tên. Dynamic import, Nest module wiring
và scripts/verifier được coi là consumer cần kiểm tra riêng.

## 15. Refactor đã thực hiện

1. Chuyển session request contract về Auth API boundary.
2. Dùng một JSON request-header constant cho bốn feature API.
3. Chuẩn hóa Flight Plan, report, analysis và public model query keys.
4. Chuyển MapLibre loader từ Flight Plans internals sang shared map infrastructure.
5. Xóa Admin placeholder đã được chứng minh không còn dùng.
6. Khôi phục wrapping cho status badge dài theo contract đã tài liệu hóa.
7. Thêm architecture/query-key regression tests.

## 16. Component giữ riêng và lý do

- Route Map và Restricted Zone Map: khác geometry và interaction lifecycle.
- Lazy map wrappers: khác responsive/fallback dimensions.
- Domain status presentation: cùng Badge primitive nhưng khác semantics.
- Auth form inputs và generic FormField: Auth có icon/password visibility contract.
- Archive, publish, revoke và mark-invalid dialogs: dùng chung primitive nhưng nội
  dung, irreversible semantics và validation thuộc từng feature.
- Admin list states và public query errors: Admin nhận message đã map; generic
  query state tự normalize error và resource action.

## 17. Deferred refactors

| Ưu tiên | Refactor | Điều kiện trước khi làm |
| ------- | -------- | ----------------------- |
| P1 | Tách Route Editor thành analysis orchestration, waypoint inspector và map shell | Playwright flow add/drag/save/analyze và visual regression |
| P1 | Tách Route Map lifecycle khỏi overlays | Browser/WebGL test cho style load, resize, markers, restricted zones và geolocation |
| P1 | Tách Wizard hydrate/guard/persistence | Regression runtime cho Strict Mode, refetch, Back/Continue và submit cuối |
| P2 | Tách Drone management forms/cards/detail | Focus/dialog/mutation/cache tests theo từng workflow |
| P2 | Tách Flight Log manual form, CSV upload và list | Giữ shared plan-selection contract và upload quarantine states |
| P2 | Chia `admin-api.ts` theo user/model/zone/rule/audit | Public export strategy rõ, tránh circular imports với validation/presentation |
| P2 | Tách backend service lớn theo command/read/policy | Integration test transaction, audit atomicity và ownership |

## 18. Regression tests

Test mới `api-boundary-contracts.spec.ts` xác minh:

- Request/JSON header contract thuộc Auth API boundary.
- Feature API không phụ thuộc Drone domain để lấy request type.
- Admin map dùng shared MapLibre loader.
- Selection/report/restricted-zone query keys có shape ổn định.

Focused suites đã bao phủ API client, Flight Logs, report, Route Editor, Route Map,
Admin pages và Restricted Zone map lifecycle. Kết quả đầy đủ nằm ở mục 20.

## 19. Manual QA

Web, API và hạ tầng local đều đang chạy. HTTP smoke test xác nhận `/`, `/login`,
`/register`, `/dashboard` và `/admin` trả 200; response của protected route chỉ
chứng minh Next route shell render, không chứng minh client-side authorization.
`/health`, `/health/live` và `/health/ready` trả 200. Readiness xác nhận MySQL,
Redis, migrations, analysis queue, object storage và ClamAV đều `UP`.

Môi trường thực thi không cung cấp browser binding. Vì vậy chưa thể xác nhận bằng
trình duyệt:

- Login/register, session redirect và Auth states.
- Planner, MapLibre, waypoint interaction và analysis modal.
- Drone/battery, Admin models/zones/operations workflows.
- Desktop, mobile, 200% zoom và dark mode.
- Keyboard focus, screen-reader announcements và visual accessibility.

Không dùng HTTP 200 hoặc jsdom test để thay thế các kết luận manual này.

## 20. Validation

| Command | Exit code | Kết quả |
| ------- | --------: | ------- |
| Focused API/cache/feature tests (6 file) | 0 | 62 test pass |
| Focused map/Admin tests (4 file) | 0 | 69 test pass |
| `pnpm format` | 0 | Pass; chỉ format file trong worktree |
| `pnpm format:check` | 0 | Pass |
| `pnpm lint` | 0 | Pass, không warning |
| `pnpm typecheck` | 0 | API source/test/scripts và web pass |
| Web test lần đầu | 1 | 520/521 pass; phát hiện status badge dùng `nowrap` trái contract |
| Focused status badge test sau sửa | 0 | 14 test pass |
| `pnpm --filter @skyroute/web test` sau sửa | 0 | 77 file, 521 test pass; có ba cảnh báo worker shutdown sau khi test đã pass |
| `pnpm --filter @skyroute/api test` | 0 | 113 file, 520 test pass |
| `pnpm build` | 0 | Nest và Next production build pass; 28 route được liệt kê |
| HTTP/runtime smoke test | 0 | Năm web route và ba health endpoint trả 200; readiness `READY` |
| `git diff --check` | 0 | Không có whitespace error tại thời điểm sau build |

Không chạy migration check vì không có thay đổi backend/database. Không chạy
manual browser QA do browser binding không khả dụng.

## 21. Rủi ro còn lại

- Các component planner/map lớn vẫn có blast radius cao và cần refactor theo từng
  responsibility với browser coverage.
- Frontend API type mirror chưa được generate từ OpenAPI.
- API/Admin service lớn có thể khó review nhưng chưa có bằng chứng duplication đủ
  mạnh để đổi transaction boundary trong audit này.
- Textual clone detector không được cài; inventory dựa trên source scan, structure
  và behavior review.
- Manual browser QA còn bị chặn bởi môi trường, nên visual, keyboard, responsive
  và WebGL runtime chưa được xác nhận trong lượt này.
- M15 release acceptance vẫn chưa hoàn tất theo `docs/tasks.md`.
