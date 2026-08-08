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

## 22. Refactor các component frontend lớn

Đợt tiếp theo được chia theo điểm dừng review trong yêu cầu: Route Map và Route Editor được xử lý
trước; Flight Plan Wizard, Drone Management và Flight Logs chỉ bắt đầu sau khi diff giai đoạn này
được kiểm tra. Baseline là branch `main`, HEAD
`6902362 fix(flight-plans): support configurable battery reserve percentages`, worktree sạch.

### Số liệu trước và sau giai đoạn 1

| Component | LOC trước | LOC sau | Effect trước/sau | Trách nhiệm trước | Trách nhiệm sau |
| --- | ---: | ---: | ---: | --- | --- |
| `route-map.tsx` | 1.543 | 1.180 | 14/14 | MapLibre instance, style source/layer, marker/data update, geolocation, overlay UI | MapLibre instance, marker/data update, geolocation và composition overlay |
| `route-editor.tsx` | 1.608 | 1.443 | 15/13 | Query/analysis, waypoint command, selection/focus, map, inspector và dialog | Query/analysis, map/inspector composition và focus UI |
| `flight-plan-wizard.tsx` | 1.073 | 641 | 7/7 | Step index, validation routing, hydrate/default values, query/save orchestration và toàn bộ step UI | Query/save orchestration, hydrate effects và composition các step |

LOC không phải thước đo duy nhất. Phần được chuyển ra gồm `route-map-layers.ts` 260 dòng,
`route-map-overlays.tsx` 144 dòng, `use-route-waypoint-commands.ts` 247 dòng và
`route-editor-guide-dialog.tsx` 90 dòng. Tổng source tăng nhẹ do contract/type và test boundary rõ
hơn; hai effect waypoint được chuyển vào hook cùng concern thay vì bị xóa.

### Route Map

**Vấn đề trước:** `RouteMap` vừa sở hữu MapLibre instance, vừa khai báo toàn bộ source/layer và
pattern image, vừa chứa legend và chi tiết Restricted Zone. Style reload phải đọc qua một block lớn
để xác định tính idempotent; presentation import trộn với lifecycle import.

**Boundary mới:** `route-map-layers.ts` sở hữu stable source/layer IDs, source creation, layer
creation, debug visibility và `setGeoJsonSourceData`. `ensureRouteMapStyleLayers` là một entry point
idempotent cho `style.load`. `route-map-overlays.tsx` sở hữu legend và zone detail thuần trình bày.
`RouteMap` vẫn là owner duy nhất tạo/xóa MapLibre instance và đăng ký/cleanup listener.

**Source/layer lifecycle:** style load chỉ gọi `ensureRouteMapStyleLayers`; rerender waypoint,
Restricted Zone hoặc selection chỉ gọi `setData` trên source ổn định. Không có `removeSource`,
`removeLayer`, map `key` hoặc query-cache access trong controls. Listener vẫn được cleanup bằng đúng
reference đã đăng ký.

**Tests:** 34 Route Map regression tests tiếp tục bao phủ một map instance, style reload idempotent,
listener cleanup, resize, geolocation, marker drag, route/restricted-zone `setData`, viewport
coalescing và không request do rerender không liên quan.

**Rủi ro còn lại:** 14 effect đồng bộ external MapLibre/geolocation system vẫn nằm trong owner.
Không tách nóng từng effect thành nhiều hook vì sẽ phân tán cùng map refs và cleanup ownership; chỉ
nên tiếp tục khi có browser/WebGL visual regression ổn định.

### Route Editor

**Vấn đề trước:** thao tác add/update/remove/reorder/home/geolocation thay đổi React Hook Form,
selection, pending selection, announcement và map mode trực tiếp trong component. Guard HOME và
move bounds dựa một phần vào trạng thái disabled của JSX.

**Boundary mới:** `useRouteWaypointCommands` là command boundary cho `addWaypoint`,
`updateCoordinates`, `removeWaypoint`, `reorderWaypoint`, `createHome`, home replacement và map/user
location. React Hook Form vẫn là source of truth; hook chỉ giữ ref mới nhất để callback MapLibre và
geolocation không dùng draft cũ. Selection pending và stale-selection cleanup cùng nằm trong hook.
`route-editor-guide-dialog.tsx` tách presentation/focus-return của help workflow khỏi orchestration.

**Command contract:** pure helper kiểm tra selection sau delete và move target không cho di chuyển
HOME hoặc vượt route bounds. Command giữ client ID, gọi field-array API không mutate, đánh dấu dirty
và validate khi cập nhật tọa độ, đồng thời phát announcement và selection nhất quán.

**State ownership sau refactor:** form state thuộc React Hook Form; query/analysis state thuộc
TanStack Query và `useAnalysisProgress`; map/geolocation external state thuộc `RouteMap`; panel,
dialog và focus state vẫn thuộc Route Editor UI. Không thêm context hoặc copy API response vào local
state.

**Tests:** 31 Route Editor regression tests giữ add/drag/manual/reorder/delete, HOME, geolocation,
dirty save, analysis submit/retry/modal và focus behavior. Bốn pure command tests mới bảo vệ delete
selection, immutable move target, HOME và boundary guard. Route Map test được chạy cùng Route Editor
để chứng minh UI state không remount map.

**Rủi ro còn lại:** query/result orchestration vẫn lớn và có 11 query, 5 mutation. Analysis UI đã
có `AnalysisModal`, `AnalysisPanel`, result components và `useAnalysisProgress`; tách query owner
tiếp trong cùng diff sẽ tăng blast radius mà không có browser analysis regression đầy đủ.

### Flight Plan Wizard

**Baseline và vấn đề trước:** phase này bắt đầu từ HEAD `d3af633` với worktree sạch. Wizard có 1.073
dòng và dùng numeric step `1 | 2 | 3` ở navigation, guard, validation redirect và JSX. Cùng file sở
hữu default/hydrate mapping, validation presentation, fieldset Drone, fieldset Pin/thời gian, Route
form/footer, query và persistence. Những regression trước đây về submit khi vào Route, mất battery
khi hydrate/refetch và duplicate create khiến transaction boundary cần được giữ nguyên.

**Boundary mới:** `flight-plan-wizard-steps.ts` định nghĩa ID ổn định `drone`, `battery-time`,
`route`, thứ tự và field chỉ được validate khi Continue. `useFlightPlanWizardNavigation` sở hữu step
state, summary, Back/Continue và redirect tới field lỗi đầu tiên khi final validation thất bại.
`flight-plan-wizard-validation.ts` chuyển lỗi React Hook Form thành summary target bằng pure
mapping. `flight-plan-wizard-values.ts` sở hữu default values, persisted-plan hydration, route point
client ID và speed specification.

Ba boundary presentation là `flight-plan-wizard-fields.tsx`,
`flight-plan-wizard-navigation.tsx` và `flight-plan-wizard-route-step.tsx`. Các field dùng trực tiếp
`FormProvider`; không copy form value sang local state. Route step nhận `RouteEditor` qua composition
thay vì bọc API/query contract vào giant prop object. Owner còn 641 dòng và tiếp tục là nơi duy nhất
sở hữu query, create/update/replace persistence, conflict recovery, dirty exit và analysis-save
orchestration.

**Behavior được giữ:** Continue luôn là `type="button"`, chỉ trigger fields của step hiện tại và
không nằm trong final form. Route chỉ submit khi submitter có đúng explicit intent. Final action vẫn
validate toàn form, guard battery/drone reference và speed limit trước mutation. Create draft sau
route failure vẫn được tái sử dụng, duplicate submit vẫn bị chặn bởi form identity, battery hydrate
và refetch không làm mất selection. Route Editor/Map không bị sửa trong phase này.

**Tests:** hai pure suite mới bảo vệ stable step order/fields, navigation boundary, invalid-step
routing, nested waypoint error target, persisted battery hydration, numeric route mapping và unique
client ID. Characterization suite hiện có tiếp tục bảo vệ validation/focus, create/edit hydrate,
battery compatibility/refetch, Back/Continue, explicit final submit, route order, conflict/retry,
dirty exit và double-submit lock. Focused Wizard + Route Editor + Route Map pass 6 file, 92 test.

**Điểm dừng review:** phase Flight Plan Wizard hoàn tất tại đây. Drone Management và Flight Logs
chưa được sửa; đây là review gate bắt buộc trước khi bắt đầu phase tiếp theo.

### Drone Management

**Baseline và responsibility map trước:** phase bắt đầu tại branch `clean-code`, HEAD `6531db3`,
worktree sạch. `drone-management-page.tsx` có 1.270 dòng, sáu `useState` (hai form error, selected ID
và ba dialog/confirmation state), ba query, ba mutation instance xử lý sáu command, hai React Hook
Form và một archive flow. Page vừa sở hữu HTTP/query cache, selection, editor object, mutation
invalidation, form/dialog, card/list/detail, loading/error/empty và responsive composition. Không có
effect; pin được tải một lần từ endpoint owner-scoped `GET /batteries` rồi lọc theo drone ở client.

```text
DroneManagementPage
├─ models/drones/batteries queries
├─ selected drone ID và battery filter
├─ create/edit Drone form
├─ create/edit Battery form
├─ save/archive mutations và cache invalidation
├─ archive confirmation
└─ list/card/detail/loading/error/empty presentation
```

**Boundary sau:** page còn 203 dòng và chủ yếu compose `useDroneManagementQueries`,
`useDroneManagementSelection`, `useDroneManagementMutations`, hai form dialog, hai inventory panel
và archive dialog. Form state/error ở `DroneFormDialog` và `BatteryFormDialog`; presentation không
gọi query hoặc mutation. `form-submit-lock.ts` giữ duplicate-submit contract chung của đúng hai form,
không tạo CRUD/form framework. Editor state là discriminated union chứa ID, không giữ response object.

```text
DroneManagementPage
├─ useDroneManagementQueries (owner duy nhất của 3 query)
├─ useDroneManagementSelection (requested ID + record/batteries derived)
├─ useDroneManagementMutations (6 command, cache lifecycle)
├─ DroneListPanel / DroneDetailPanel (presentation)
├─ DroneFormDialog / BatteryFormDialog (RHF + Zod + form errors)
└─ ArchiveInventoryDialog (confirmation/pending/error)
```

**Query và selection ownership:** `useDroneManagementQueries` là consumer duy nhất của catalog,
Drone inventory và Battery inventory trong route. Query pin chỉ bật khi owner có ít nhất một drone;
backend hiện không có filter pin theo drone nên cache vẫn dùng key canonical
`droneQueryKeys.batteries`, phục vụ cả card count và Wizard. Panel không fetch lại và luôn lọc bằng
resolved selected ID, vì vậy không gắn pin cũ cho drone mới; đổi selection không tạo request cần
cancel. Selected record luôn được tìm lại trong query data. Initial selection dùng record đầu như
behavior cũ, ID hợp lệ được giữ qua reorder/refetch, record biến mất fallback về record đầu, list
rỗng trả `null`, create chọn ID mới sau invalidation và archive xóa requested ID an toàn.

**Mutation và dialog ownership:** API client chỉ giữ HTTP contract. Mutation hook sở hữu create/update
Drone, create/update Battery, archive hai loại, invalidation đúng resource và dashboard. Form dialog
giữ pending, safe error mapping và draft khi request lỗi; background refetch không gọi `reset` và
không remount form khi ID edit giữ nguyên. Archive failure giữ confirmation mở, success cập nhật cache
và selection. `useDialogTriggerFocus` trả focus về action mở Drone/Battery form; archive giữ contract
focus heading hiện có. Payload không thêm owner/status, công thức và presentation pin không đổi.

**Duplication và abstraction:** list/detail dùng chung feature-local presentation functions và shared
`StatusBadge`, `ConfirmationDialog`, form messages, button styles. Drone và Battery form vẫn tách riêng
vì field, payload và create/update semantics khác nhau; không tạo universal entity dialog, generic CRUD
mutation factory, global store hoặc status registry. `DroneFormDialog` (400 dòng) và inventory panels
(443 dòng) còn lớn nhưng mỗi file có một concern liền mạch; chỉ nên tách tiếp khi có consumer hoặc
workflow độc lập mới.

| Component/boundary | LOC trước | LOC sau | Effect trước/sau | Query trước/sau | Mutation trước/sau |
| --- | ---: | ---: | ---: | ---: | ---: |
| Page owner | 1.270 | 203 | 0/0 | 3/0 trực tiếp | 3/0 trực tiếp |
| Query hook | 0 | 37 | 0/0 | 0/3 | 0/0 |
| Mutation hook | 0 | 84 | 0/0 | 0/0 | 0/3 |
| Selection hook | 0 | 40 | 0/0 | 0/0 | 0/0 |

Tổng source tăng do import/type và boundary rõ hơn; LOC không được dùng như bằng chứng duy nhất.
Characterization bổ sung bảo vệ selection/refetch/fallback, battery context, form draft khi background
refetch hoặc API lỗi, archive failure và focus return. Focused Drone suite pass 4 file/26 test trước
focus fix; cuối phase Drone + button semantics pass 5 file/36 test. Full web pass 81/82 file,
563/564 test; failure duy nhất vẫn là baseline `status-badge.spec.tsx` yêu cầu `break-words` trong khi
component ngoài diff dùng `whitespace-nowrap`. Format, lint, typecheck, form audit, internal-code audit,
button-color audit và root production build pass. Vietnamese verifier vẫn chỉ fail baseline ngoài diff
do `occurrences` trong hai file Admin.

Playwright Chrome với API/MySQL thật pass 1/1: mỗi inventory API query một lần khi load, chọn đúng
drone/pin, create/edit Drone, injected 500 giữ dialog và draft, create/edit/archive pin, archive Drone,
focus return bằng keyboard, viewport `390x844`, không horizontal overflow và page scale 200%. Fixture
được xóa trong `afterAll`. In-app browser binding không khả dụng nên không tuyên bố manual QA bằng mắt;
desktop flow được Playwright chạy ở viewport mặc định, mobile/keyboard/zoom là automated browser QA.

**Điểm dừng review:** phase Drone Management hoàn tất tại đây. Flight Logs chưa được sửa; cần review
diff, ownership và kết quả trên trước khi bắt đầu phase tiếp theo.

### Flight Logs

Phase Flight Logs đã hoàn tất ở review gate trên hai route `/flight-logs` và `/flight-logs/:id`,
không mở lại Route Map, Route Editor, Flight Plan Wizard hoặc Drone Management.

#### Responsibility map trước refactor

```text
FlightLogListPage (1.069 dòng)
├─ query danh sách, filter và pagination
├─ manual-entry form, schema và mutation
├─ CSV form, file validation, preview và upload mutation
├─ flight-plan và analysis option query
├─ table/card responsive
└─ status presentation

FlightLogDetailPage (754 dòng)
├─ detail query và polling
├─ malware scan, processing và quality presentation
├─ prediction/actual comparison
├─ confirmation eligibility và blocker presentation
├─ confirm, mark-invalid và mapping mutation
└─ dialog, error và reason-code mapping
```

List và detail page đều giữ quá nhiều server-state, form-state, mutation lifecycle và presentation
branch. Detail polling nằm cùng cây JSX lớn nên khó chứng minh chỉ có một query owner và dừng đúng
terminal state.

#### Responsibility map sau refactor

| Boundary | LOC | Trách nhiệm |
| --- | ---: | --- |
| `flight-log-list-page.tsx` | 162 | Filter/page/editor state cấp trang và composition |
| `flight-log-detail-page.tsx` | 162 | Detail composition và trạng thái mở dialog |
| `flight-log-manual-form.tsx` | 256 | Manual schema binding, validation và create mutation |
| `flight-log-upload-form.tsx` | 312 | CSV schema, file validation, preview và upload mutation |
| `flight-logs-list.tsx` | 320 | Filter controls, loading/error/empty và table/card presentation |
| `flight-log-detail-sections.tsx` | 436 | Security, processing, quality, actual và comparison sections |
| `flight-log-detail-dialogs.tsx` | 154 | Mapping và mark-invalid dialog lifecycle |
| `use-flight-log-queries.ts` | 43 | List/detail query ownership và detail polling policy |
| `use-flight-log-action-mutations.ts` | 37 | Confirm, mark-invalid, mapping và targeted invalidation |
| `use-flight-log-input-options.ts` | 27 | Plan, analysis và CSV schema query ownership |
| `flight-log-form-schema.ts` | 123 | Manual và CSV schema riêng, không tạo generic form abstraction |

`useFlightLogsQuery` là owner duy nhất của list query. `useFlightLogDetailQuery` là owner duy nhất của
detail query và dùng chính query đó để poll mỗi 3 giây khi malware scan hoặc processing còn hoạt
động. Polling trả `false` khi không có dữ liệu, quality không còn `INCOMPLETE`, hoặc scan/processing
đã terminal; không có `setInterval`, query detail thứ hai hoặc timer còn sống sau unmount. AbortSignal
từ TanStack Query được truyền đến API client, còn background refetch giữ dữ liệu thành công gần nhất.

Manual entry và CSV upload giữ form/schema/mutation lifecycle riêng. Upload vẫn đi qua multipart,
quarantine, ClamAV và processing hiện có; không có đường tắt scanner. Confirm và mark-invalid vẫn dùng
eligibility, quality, comparison và blocker do backend trả về. Mutation chỉ invalidate detail hiện tại
và prefix list Flight Logs. Status/reason code đi qua presentation catalog, không render raw enum.
Đóng manual/upload editor trả focus về đúng trigger bằng `requestAnimationFrame`; form lỗi giữ nguyên
dữ liệu người dùng.

#### Validation phase Flight Logs

| Kiểm tra | Kết quả |
| --- | --- |
| `pnpm format` / `pnpm format:check` | Pass |
| `pnpm lint` | Pass, không warning |
| `pnpm typecheck` | API source/test/scripts và web pass |
| Focused Flight Logs + upload controls | 3 file, 47 test pass |
| Full web | 82/83 file, 582/583 test pass; chỉ còn baseline `status-badge.spec.tsx` |
| Playwright Chromium với API/MySQL/MinIO/ClamAV thật | 2/2 pass: manual create/actions và CSV quarantine-processing; terminal state không poll tiếp |
| `pnpm build` | Pass: NestJS API và Next.js production build, 28 route thành công |
| Form validation audit | Pass với manual/upload form owner mới |
| Upload control audit | Pass; `FileDropzone` chỉ có một native file input dùng chung |
| Internal-code presentation verifier | Pass |
| Vietnamese verifier | Baseline failure ngoài diff tại hai file Admin chứa `occurrences` |
| Status badge static audit | Flight Logs pass; còn baseline Admin và Route Map ngoài phase |
| Docker infrastructure | MySQL, Redis, object storage và ClamAV healthy; không reset volume |
| `git diff --check` | Pass |

Manual browser binding không khả dụng. Playwright Chromium đã kiểm tra luồng thật, viewport mobile và
200% zoom, nhưng không được báo cáo thay cho manual screen-reader hoặc toàn bộ ma trận visual và
accessibility.

**Điểm dừng review:** phase Flight Logs hoàn tất tại đây. Không commit, push hoặc tag trước khi review
diff, ownership và validation evidence.

### Duplication và abstraction

Không tạo universal map/editor component. Route Map và Restricted Zone geometry editor tiếp tục giữ
riêng vì geometry và lifecycle khác nhau. `route-map-layers.ts` và waypoint command hook là boundary
kỹ thuật/domain của một feature, không phải shared abstraction giả có boolean mode. Shared UI hiện
có (`ConfirmationDialog`, dialog primitive, form message) tiếp tục được dùng mà không bọc thêm.

### Validation giai đoạn 1

Baseline focused test pass 5 file, 108 test. Baseline `format:check`, lint, typecheck và web build
pass. Full web baseline có 542/543 test pass; failure có sẵn, ngoài phạm vi, tại
`status-badge.spec.tsx` vì component dùng `whitespace-nowrap` trong khi test yêu cầu `break-words`.
Focused sau refactor pass 3 file, 69 test; web typecheck và `git diff --check` pass. Kết quả full
validation cuối của worktree được ghi ở báo cáo thực thi của lượt này; failure baseline không được
che hoặc sửa lẫn vào refactor.

| Validation cuối | Kết quả |
| --- | --- |
| `pnpm format` / `pnpm format:check` | Pass |
| `pnpm lint` | Pass, không warning sau khi loại import cũ và khai báo dependency ref |
| `pnpm typecheck` | API source/test/scripts và web pass |
| Route Map + Route Editor focused | 3 file, 69 test pass |
| `pnpm --filter @skyroute/web test` | 78/79 file, 546/547 test pass; chỉ còn đúng status-badge baseline failure |
| `pnpm build` | Pass sau khi dừng Next dev đang giữ `.next/types`; API và 28 web route build thành công |
| `test:e2e:map` với API/Web local và `NEXT_PUBLIC_MAP_DEBUG=1` | 2 real-Chrome test pass: map lifecycle/request metrics và wizard không remount/submit khi vào route step |
| `audit:form-validation-ui` | Pass |
| `verify:ui-dialogs:static` | Baseline failure ngoài diff: `file-dropzone.tsx` dùng `absolute inset-0` ngoài allowlist |
| `verify:m14-accessibility-planner` | Build và 6 file/59 test pass, sau đó baseline static assertion lỗi vì verifier vẫn tìm label trong file form cũ đã được tách từ trước |
| `git diff --check` | Pass |

### Validation phase Flight Plan Wizard

| Kiểm tra | Kết quả |
| --- | --- |
| Baseline focused Wizard + Drone + Flight Logs | 3 file, 43 test pass |
| Baseline `format:check` / lint / typecheck / web build | Pass |
| Baseline full web | 78/79 file, 546/547 test pass; chỉ lỗi có sẵn `status-badge.spec.tsx` |
| Focused Wizard + Route Editor + Route Map | 6 file, 92 test pass |
| `pnpm format` / `pnpm format:check` | Pass |
| `pnpm lint` | Pass, không warning |
| `pnpm typecheck` | API source/test/scripts và web pass |
| Full web sau refactor | 80/81 file, 552/553 test pass; chỉ còn đúng baseline `status-badge.spec.tsx` (`break-words` so với `whitespace-nowrap`) |
| Full API | 113/113 file, 521/521 test pass; chỉ có cảnh báo Node 20 support horizon từ AWS SDK |
| `pnpm build` | Pass; API NestJS và web Next.js production build, 28 route thành công |
| `test:e2e:map` với API/Web/MySQL thật | 2/2 Chrome test pass; create Wizard không POST khi vào Route, MapLibre runtime/lifecycle pass và fixture được cleanup |
| `audit:form-validation-ui` | Pass sau khi verifier được cập nhật để kiểm tra composition, validation mapping và navigation hook tại đúng file owner mới |
| `verify:ui-language-vi` | Baseline failure ngoài diff: verifier vẫn bắt từ `occurrences` trong `admin-api.ts` và `safety-rule-draft.ts` |
| Docker infrastructure | MySQL, Redis, object storage và ClamAV healthy; không reset volume |
| `git diff --check` | Pass |

Không có manual browser session trong phase này. Playwright dùng Chrome thật ở viewport mobile cho
create Wizard nhưng không thay thế manual QA đầy đủ về screen reader và toàn bộ ma trận responsive.

Không có browser binding tương tác trong môi trường Codex nên không tuyên bố manual QA desktop,
mobile, 200% zoom, keyboard hoặc screen reader. Playwright Chrome runtime nêu trên là automated E2E,
không thay thế ma trận manual accessibility/visual.
