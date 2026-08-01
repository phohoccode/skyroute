# SkyRoute Flight Planning End-to-End Audit

## 1. Pham vi

Audit cac route `/flight-plans`, `/flight-plans/new`, `/flight-plans/:id` va
`/flight-plans/:id/report`, cung cac contract frontend, API, MySQL, Redis, BullMQ,
SSE va provider truc tiep phuc vu luong lap ke hoach bay MVP.

Audit khong thay doi nghiep vu an toan, khong bo hard blocker, khong them Phase 2,
khong reset du lieu/queue/volume va khong sua migration da ap dung.

## 2. Kien truc luong

```text
Next.js App Router
-> FlightPlanWizard / RouteEditor / AnalysisModal / ReportPage
-> typed API client + TanStack Query + authenticated SSE stream
-> NestJS controller + ownership guard/policy + Zod DTO
-> TypeORM transaction + MySQL spatial schema
-> analysis snapshot + BullMQ/Redis
-> restricted-zone/weather/terrain/battery/safety pipeline
-> persisted result + SSE event + report/READY policy
```

## 3. Ma tran UI -> API -> database/job

| Buoc | UI | Frontend state | API | Backend service | Database/job | Ket qua mong muon |
| --- | --- | --- | --- | --- | --- | --- |
| 1. Mo danh sach | `FlightPlanListPage` | list filter/query | `GET /flight-plans` | `FlightPlansService.list` | `flight_plans`, `waypoints` | Chi hien plan active cua owner |
| 2. Tao plan | Wizard buoc 1-3 | RHF draft | `POST /flight-plans` | `FlightPlansService.create` | transaction `flight_plans` | Tao DRAFT mot lan |
| 3. Chon drone | Buoc Drone | `userDroneId` | `GET /user-drones` | user-drone read service | `user_drones` | Chi chon drone active cua owner |
| 4. Chon pin | Buoc Pin va thoi gian | `batteryId` | `GET /batteries` | battery read/service validation | `batteries` | Pin active thuoc drone da chon |
| 5. Chon thoi gian | Buoc Pin va thoi gian | `scheduledAt` local | create/update plan | `FlightPlansService` | `scheduled_at DATETIME(3)` | Local time duoc gui bang ISO va hydrate dung |
| 6. Dat reserve | Buoc Pin va thoi gian | `reservePercent` | create/update plan | DTO + battery snapshot | `reserve_percent` | Luu theo percent, khong doi sang ratio ngam |
| 7. Dat HOME | Route editor/map | waypoint order 0 | `PUT /flight-plans/:id/waypoints` | waypoint validation/store | `waypoints POINT SRID 4326` | Dung mot HOME |
| 8. Them waypoint tren map | Route map | RHF field array | replace waypoints khi save | waypoint store | `waypoints` | Them diem khong duplicate |
| 9. Nhap waypoint thu cong | Waypoint panel | RHF field array | replace waypoints khi save | Zod + route validation | `waypoints` | Toa do/altitude/speed hop le |
| 10. Sua waypoint | Waypoint panel | RHF dirty state | replace waypoints | optimistic version check | transaction route replacement | Map va form dong bo |
| 11. Keo waypoint | MapLibre marker | RHF dirty state | replace waypoints | waypoint store | spatial point | Toa do moi duoc luu |
| 12. Sap xep waypoint | Waypoint panel | field-array move | replace waypoints | unique order validation | unique plan/order | HOME giu order 0 |
| 13. Xoa waypoint | Waypoint panel | field-array remove | replace waypoints | complete-route validation | transaction route replacement | Khong de order trung |
| 14. Tinh lo trinh | Route calculation panel | query theo route version | `GET /flight-plans/:id/route-calculation` | `RouteCalculationService` | persisted route | KPI/segment/timeline cung version |
| 15. Luu plan | Wizard final form | mutation lock + RHF dirty | PATCH + PUT waypoints | `FlightPlansService` | transaction + route version | Khong duplicate/partial silent |
| 16. Mo lai plan | Edit route | detail query hydrate RHF | `GET /flight-plans/:id` | `getById` | plan + waypoints | Du lieu da luu con nguyen |
| 17. Chinh sua plan | Edit wizard | expected route version | PATCH/PUT | service + state transition | increment route version | Analysis cu outdated |
| 18. Phan tich | Analysis action | analysis mutation | `POST /flight-plans/:id/analyses` | submission + snapshot | analysis row + BullMQ job | QUEUED mot lan |
| 19. Theo doi tien do | Analysis modal | SSE/poll state | `GET /analyses/:id/events` | events/read service | Redis pub/sub + DB lifecycle | QUEUED -> RUNNING -> terminal |
| 20. Dong/mo modal | Fullscreen dialog | visibility doc lap status | `GET /analyses/:id` | read service | analysis row | Khong tao job/SSE trung |
| 21. Xem ket qua | Analysis panel | provider queries | analysis provider endpoints | read services | persisted snapshots/results | Modal va report nhat quan |
| 22. Phan tich lai | Retry/refresh action | previous/current analysis IDs | retry/refresh endpoints | submission service | analysis moi + job moi | Khong mutate ket qua lich su |
| 23. Xem bao cao | Report page | report query | `GET /flight-plans/:id/report` | report service | latest/current completed analysis | Hien provenance, blocker, score |
| 24. Chuyen READY | Report action | mutation + expected version | `POST /flight-plans/:id/ready` | ready eligibility/service | READY provenance | Chi latest current analysis du dieu kien |
| 25. Clone | List action | clone mutation | `POST /flight-plans/:id/clone` | `FlightPlansService.clone` | plan/waypoint copies | Khong clone analysis hien tai |
| 26. Archive | List confirmation | archive mutation | `DELETE /flight-plans/:id` | `FlightPlansService.archive` | soft archive | Khong hard delete |
| 27. Analysis outdated | Editor/report/status | route-version comparison | detail/report/events | read/report/state services | immutable old analysis | Canh bao va bat buoc analyze lai |

## 4. Danh sach kich ban kiem thu

| ID | Kich ban | Trang thai |
| --- | --- | --- |
| E2E-01 | Tao plan, hai waypoint, reorder, calculate, save, refresh | API integration va component test pass; browser manual bi chan |
| E2E-02 | Sua/drag waypoint, save, route version tang, analysis cu outdated | API/component test pass; MapLibre manual bi chan |
| E2E-03 | QUEUED -> RUNNING -> COMPLETED, dong/mo, report | Queue runtime va modal/report test pass; browser manual bi chan |
| E2E-04 | Dong modal khi running, mo lai khong tao job moi | Component regression test pass; browser manual bi chan |
| E2E-05 | Route chua luu khong duoc analyze silent | Component regression test pass; browser manual bi chan |
| E2E-06 | Failure co reason va retry/action phu hop | Controlled queue/API/component test pass |
| E2E-07 | User B khong doc/sua/analyze plan cua User A | API integration pass, gom latest-analysis endpoint |
| E2E-08 | Dependency archived: plan cu doc duoc, plan moi khong chon duoc | API/unit coverage pass; browser manual bi chan |
| E2E-09 | Tao/sua/luu co ban tren mobile | Static/component accessibility pass; browser mobile bi chan |

## 5. Phat hien P0

Chua co phat hien P0 duoc xac nhan.

## 6. Phat hien P1

| ID | Khu vuc | Loai | Mo ta | Bang chung | Root cause | Huong xu ly |
| --- | --- | --- | --- | --- | --- | --- |
| FP-P1-001 | Edit/analysis | State/API | Refresh `/flight-plans/:id` lam mat kha nang mo lai analysis dang chay, da hoan tat hoac that bai | `RouteEditor` khoi tao `analysisId` bang `null`; frontend khong co latest-analysis query; `AnalysisReadService.getLatestOwned()` chua co controller route | Analysis selection chi duoc tao tu response submit/retry trong local component state | Da sua: expose owned latest-analysis contract, hydrate mot lan theo plan, giu modal visibility doc lap |

## 7. Phat hien P2

| ID | Khu vuc | Loai | Mo ta | Bang chung | Root cause | Huong xu ly |
| --- | --- | --- | --- | --- | --- | --- |
| FP-P2-001 | Latest-analysis read | API | Service latest read tra 404 khi plan hop le chua co analysis va danh dau `isLatestAttempt` sai cho moi row duoc map | `getLatestOwned()` throw khi query analysis rong; `toDetail()` hard-code cac co latest | Service suy dien su ton tai plan tu tap analysis va khong tinh co theo toan bo tap ket qua | Da sua: xac minh ownership bang plan, tra ba gia tri null, map co latest theo tap ket qua |
| FP-P2-002 | API verifier | Test contract | Verifier flight-plan fail sau khi list API chuyen sang pagination envelope | `verify-m3.4.ts` van assert response la array | Verifier cu khong theo typed list contract hien tai | Da sua verifier dung `items`, `page`, `pageSize`, `total`, `totalPages` |
| FP-P2-003 | Queue verifier | Test runtime | Lan chay doc lap dau tien cua `verify:m5-foundation` hoan tat cleanup nhung process khong thoat truoc timeout 10 phut | Process verifier con ton tai sau timeout; khong con temp database/Redis key; cung verifier pass khi duoc chay lai boi `verify:m9-complete` | Handle runtime khong on dinh chua duoc khoanh vung trong audit nay | Chua sua; theo doi handle worker/Redis o lan chay doc lap tiep theo |

## 8. Phat hien UI/accessibility

Verifier accessibility da pass 39 test cho planner, dialog, keyboard semantics, reduced motion
va production HTTP smoke. Manual QA tai 1440x900, 1280x720, 1024x768, 768x1024,
390x844, 360x800 va 200% zoom chua the chay vi Browser runtime tra ve
`No browser is available`. Vi vay chua co ket luan manual ve WebGL, tile, geolocation,
horizontal overflow, touch target hay focus trap tren browser that.

## 9. Cac loi da sua

- Them `GET /flight-plans/:id/analyses/latest`, dung auth va ownership hien co.
- Sua latest-analysis classification va truong hop plan hop le chua co analysis.
- Hydrate analysis dang chay/hoan tat/that bai vao edit route sau hard refresh ma khong tu mo modal.
- Chan response hydration den tre ghi de analysis vua submit.
- Chuan hoa verifier M3.4 theo pagination contract va them runtime assertion cho endpoint moi.

## 10. Cac loi chua sua

- Khong con P0/P1 da xac nhan trong pham vi static, unit, integration va verifier da chay.
- `FP-P2-003` con mo: standalone queue verifier tung bi treo sau khi cleanup, du lan chay lai pass.
- Toan bo manual browser QA con bi chan; day la gioi han kiem chung, khong phai bang chung khong co loi UI/runtime.

## 11. Regression tests

- `analysis-read.service.spec.ts`: 4 test cho empty latest result, latest classification,
  ownership/not-found va flags cua analysis cu.
- `route-editor.spec.tsx`: them test hydrate latest analysis sau refresh va race response den tre;
  toan file co 12 test cho edit, modal, submit lock, result/failure/outdated va accessibility.
- `verify-m3.4.ts`: assertion MySQL/API that cho empty latest result va cross-owner `404`.
- Full web: 59 test files, 290 tests pass.
- Full API: 103 test files, 443 tests pass.

## 12. Runtime evidence

- Docker health: MySQL `8.4.10`, Redis `7.4.9` va MinIO healthy.
- Migration: 38 migration da ap dung; `migration:check` khong co pending migration.
- Flight-plan API runtime: `verify:m3.4` tao database tam, plan ID `1`, route version
  duoc kiem tra tu `0` den cac lan tang tiep theo, ownership/clone/archive/transaction rollback pass.
- Latest-analysis runtime: plan ID `1` tra `{ latestAttempt: null, latestCompleted: null,
  currentCompleted: null }`; user khac nhan `404 FLIGHT_PLAN_NOT_FOUND`.
- Queue runtime trong lan `verify:m9-complete`: analysis IDs `1785597735347496`,
  `1785597735347497`, `1785597735347498`; job ID co dang
  `analysis-<analysisId>-<uuid>`; worker nhan job, chuyen `QUEUED -> RUNNING -> COMPLETED`
  cho hai analysis va `FAILED` co kiem soat cho mot job khong hop le.
- Report/READY: `verify:m10-complete` pass blocked, outdated, clean analysis va report/READY policy.
- Cac database, Redis key va queue tam cua verifier duoc cleanup; khong dung production data.

## 13. Manual QA

Khong thuc hien duoc. Browser control runtime da duoc khoi tao theo skill nhung danh sach browser
rong va mo `http://localhost:3000/` tra `No browser is available`. Theo troubleshooting policy,
khong lap lai discovery va khong thay the bang standalone Playwright. Do do chua co console/network
capture, MapLibre/WebGL/geolocation evidence, tablet/mobile screenshot hay 200% zoom evidence.

## 14. Validation commands

| Command | Ket qua |
| --- | --- |
| `pnpm format` | Pass |
| `pnpm format:check` | Pass |
| `pnpm lint` | Pass |
| `pnpm typecheck` | Pass |
| `pnpm --filter @skyroute/web test` | Pass: 59 files, 290 tests |
| `pnpm --filter @skyroute/api test` | Pass: 103 files, 443 tests |
| `pnpm build` | Pass: NestJS va Next.js production build |
| `pnpm infra:ps` | Pass: MySQL, Redis, MinIO healthy |
| `pnpm migration:show` | Pass: 38 migration applied |
| `pnpm migration:check` | Pass: no pending migration |
| `pnpm verify:m3.4` | Pass: flight-plan API, latest analysis, ownership, transaction |
| `pnpm verify:m6-analysis` | Pass: restricted-zone analysis |
| `pnpm verify:m7-complete` | Pass: provider, sampling/cache, weather evaluation |
| `pnpm verify:m8-provider-sampling` | Pass |
| `pnpm verify:m9-complete` | Pass: battery formula va queue worker runtime |
| `pnpm verify:m10-complete` | Pass: report va READY policy |
| `pnpm verify:m14-accessibility-planner` | Pass: build, HTTP smoke, 6 files/39 tests |
| `git diff --check` | Pass |

## 15. Rui ro con lai

- Cac provider thoi tiet/dia hinh la dich vu ngoai, ket qua runtime phu thuoc network va policy degraded mode.
- Browser runtime, WebGL, tile, geolocation, responsive va focus behavior phai duoc xac minh lai
  khi co browser session; unit/integration test khong thay the duoc.
- Standalone `verify:m5-foundation` co mot lan timeout sau cleanup; can trace open handles neu tai hien.
- AWS SDK canh bao Node `20.19.4` se khong duoc cac ban phat hanh sau tuan dau thang 1/2027
  ho tro; build va verifier hien tai van pass, nhung can lap ke hoach nang Node 22 truoc moc do.
- Ket qua audit la `hoan tat mot phan` do blocker manual browser, khong tuyen bo toan bo UI khong con loi.
