# Frontend Product / UI / UX Audit

Ngày audit: 2026-08-14  
Phạm vi: toàn bộ `apps/web`, ưu tiên mobile, safe refactor, không thay đổi nghiệp vụ.

## Trạng thái

**Partial**.

Các sửa đổi có độ tin cậy cao đã hoàn tất và toàn bộ Web test/build liên quan đều đạt. Tuy nhiên,
không có browser binding trong phiên làm việc (`available browsers: []`), nên chưa thể kết luận UI
đã production-ready cho nhóm người dùng chủ yếu dùng điện thoại. Automated Chrome E2E được ghi riêng,
không được coi là manual QA.

Có một mâu thuẫn tài liệu cần ghi nhận: `docs/constitution.md` xác định desktop là nền tảng chính,
trong khi yêu cầu audit đặt mobile là ưu tiên tuyệt đối. Patch chỉ cải thiện mobile usability theo cách
không làm thay đổi desktop behavior hoặc kiến trúc navigation.

## Baseline

- Branch: `main`
- HEAD khi bắt đầu: `52c8e26 feat(flight-plan-templates): add reporting and admin moderation`
- Worktree khi bắt đầu: sạch, ngoại trừ thay đổi generated của `apps/web/next-env.d.ts` xuất hiện sau build
- Staged: không có
- Web tests baseline: PASS, 90 files / 642 tests trước khi bổ sung assertion
- Build baseline: PASS
- Known baseline failures:
  - `verify:ui-language-vi`: scanner coi identifier `occurrences` là visible English text.
  - `verify:ui-motion`: bốn RAF chưa có documented exception và wizard thiếu `motion-step-enter`.
  - `verify:ui-dialogs`: `file-dropzone.tsx` dùng `absolute inset-0` ngoài allowlist modal.
  - `verify:ui-status-badges`: hai safety-rule controls có semantic color trực tiếp; `route-map.tsx`
    chưa dùng shared badge/presentation mapper.

## Audit Coverage

- Pages reviewed tĩnh: 29 App Router pages.
- Components reviewed tĩnh: 247 TypeScript/TSX source files, gồm 151 TSX files.
- Test/e2e inventory: 95 files.
- Mobile pages browser tested tự động: Drone/Battery, Flight Logs, Flight Plan Wizard/Route Map tại
  `390x844`.
- Admin pages: source, unit/integration UI tests; chưa có browser QA.
- Maps: Route Map có automated Chrome E2E; Restricted Zone và Discovery Map chỉ có test/static review.
- Forms: 18 source consumers chứa form được inventory; focused tests bao phủ report, moderation,
  Drone/Battery, Flight Log và Wizard.
- Tables: 18 table consumers được inventory; responsive strategy được review tĩnh.

## Mobile Priority Summary

### P0

- Đã sửa các map/timeline focus action cao 36px thành tối thiểu 44px.
- Đã sửa status badge ép `nowrap`, nguyên nhân khiến nhãn dài có thể tràn trên màn hình hẹp.
- Đã sửa mojibake trong Template detail/rating để nội dung tiếng Việt đọc được.

### P1

- Shared `Button size="sm"` và compact form controls hiện đạt 44px trên mobile, giữ 40px từ `sm`.
- Report form có `aria-invalid` và `aria-describedby` cho field error.
- Admin moderation không còn hiển thị raw reason enum; action hide/remove/restore có semantic hierarchy.
- Flight Log dialog dùng shared Select/Textarea thay cho control tự dựng.

### P2

- Chuẩn hóa `dashboard` thành `trang tổng quan` trong visible copy được chạm tới.
- Thay thuật ngữ kỹ thuật `snapshot` bằng `bản lưu` hoặc `phiên bản`.
- Chuẩn hóa presentation cho trạng thái moderation mới.

## Design System Before

- Button: shared variants đã tồn tại, nhưng `sm` chỉ 40px và một số feature action tự dựng cao 36px.
- Input/Select: shared default 44px; compact control 40px cả trên mobile.
- Textarea: shared minimum 96px, nhưng Flight Log dialog tự dựng control riêng.
- Card: shared Card đã tồn tại; không phát hiện lý do an toàn để đổi API trong audit này.
- Dialog: shared Dialog/AlertDialog đã tồn tại; file dropzone baseline bị verifier nhận diện nhầm như overlay.
- Badge: shared status badge tồn tại nhưng ép `whitespace-nowrap`; moderation status chưa có mapping.
- Spacing/Typography: token và Tailwind scale đã tồn tại; không tạo hệ thống thứ hai.

## Design System After

- Button default/icon: 44px; large: 48px; small: 44px mobile và 40px từ breakpoint `sm`.
- Input/Select default: 44px; small: 44px mobile và 40px từ `sm`.
- Textarea: shared `min-h-24`, `h-auto`, padding dọc 10px.
- Status text cho phép wrap; domain mapping vẫn tách riêng theo nghiệp vụ.
- Colors dùng semantic variants `primary`, `caution`, `destructive`, `outline`.
- Không thay Card, Dialog, navigation hoặc page-container API.

## Button Audit

| Area | Button | Variant/size | Before height | After height | Status |
|---|---|---|---:|---:|---|
| Shared UI | `Button sm` | mọi variant / sm | 40px | 44px mobile, 40px desktop | Fixed |
| Shared UI | icon button | mọi variant / icon | 44px | 44px | Kept |
| Battery analysis | focus timeline/map | custom compact | 36px | min 44px | Fixed |
| Weather analysis | focus map | custom compact | 36px | min 44px | Fixed |
| Terrain analysis | focus sample | custom compact | 36px | min 44px | Fixed |
| Template Discovery | remove active filter | compact | 40px | min 44px mobile | Fixed |
| Admin moderation | hide/remove/restore | caution/destructive/primary | mixed hierarchy | semantic hierarchy | Fixed |
| Auth, Wizard, Drone, Flight Log | shared default actions | default | 44px | 44px | Kept |

## Input / Select Audit

| Control | Before | After | Result |
|---|---:|---:|---|
| Shared Input default | 44px | 44px | Kept |
| Shared Select default | 44px | 44px | Kept |
| Shared compact Input/Select | 40px | 44px mobile, 40px desktop | Fixed |
| Flight Log reason Select | custom 40px | shared responsive control | Fixed |
| Flight Log notes Textarea | custom min 80px | shared min 96px | Fixed |
| Admin moderation notes | input-like sizing | shared Textarea | Fixed |

## Touch Target Audit

| Screen | Control | Hit area | Result |
|---|---|---|---|
| Shared mobile UI | small Button | min 44x44px | Pass |
| Battery results | focus timeline/map | min height 44px | Pass |
| Weather results | focus map | min height 44px | Pass |
| Terrain results | focus sample | min height 44px | Pass |
| Template filters | remove filter | min height 44px mobile | Pass |
| MapLibre native controls | third-party controls | runtime E2E only | Needs manual touch QA |

## Mobile Audit

| Page | 360px | 390px | 430px | Main issue | Result |
|---|---|---|---|---|---|
| Flight Plan Wizard | Blocked | Automated Chrome PASS | Blocked | manual touch/keyboard unavailable | Partial |
| Route Editor | Blocked | Automated Chrome PASS | Blocked | real gesture/scroll QA unavailable | Partial |
| Drone/Battery | Blocked | Automated Chrome PASS | Blocked | exact 360/430 not run | Partial |
| Flight Logs | Blocked | Automated Chrome PASS | Blocked | exact 360/430 not run | Partial |
| Template Discovery/Detail | Blocked | unit tests only | Blocked | browser binding unavailable | Partial |
| Admin moderation | Blocked | unit tests only | Blocked | lower-priority admin mobile QA unavailable | Partial |

## Horizontal Overflow

Before: status badge dùng `whitespace-nowrap`, compact actions thiếu không gian chạm và có nguy cơ ép
layout trên màn hình hẹp.

After: badge cho phép wrap; compact actions dùng minimum height mà không ép fixed width nội dung.
Automated E2E không phát hiện page-level overflow trong Drone, Flight Log và Wizard/Route flows được chạy.

Không thể xác nhận toàn bộ 29 pages không còn page-level overflow ở 360px vì browser QA bị chặn.
Các `overflow-x-auto` còn lại trong data tables/map internals được giữ có chủ đích.

## Mobile Navigation

- Shared Workspace/Admin shell và drawer được giữ nguyên.
- Admin navigation test xác nhận drawer navigation có `min-h-0 flex-1 overflow-y-auto`.
- Touch size của shared small buttons được nâng trên mobile.
- Focus trap, focus return và one-hand reach chưa được manual browser QA trong lượt này.

## Mobile Forms

- Wizard: automated Chrome xác nhận chuyển sang Route không submit sớm và map vẫn hoạt động.
- Template Use: full unit suite PASS; chưa browser QA.
- Drone/Battery: automated Chrome xác nhận query, selection, form, archive, responsive và keyboard.
- Flight Logs: automated Chrome xác nhận manual create, upload, detail actions và responsive layout.
- Admin: report/moderation form có semantic action, shared Textarea và field error ARIA; browser QA chưa có.

## Mobile Maps

- Route Editor: Chrome E2E PASS tại 390x844 và desktop; map mount lifecycle, request count, search,
  preview, confirm, save và reload đều đạt.
- Template Use: unit regression PASS; chưa có browser map evidence trong lượt này.
- Restricted Zones: static/unit coverage hiện có; chưa có browser evidence mới.
- Discovery: static/unit coverage hiện có; chưa có browser evidence mới.
- Pan/scroll, one-hand map controls và overlap tại 360/430 vẫn cần manual QA.

## Tables

| Table | Desktop | Previous mobile | New mobile | Decision |
|---|---|---|---|---|
| Admin Users/Models/Rules | table | responsive card/table patterns có sẵn | unchanged | Keep |
| Admin Audit/Moderation | table/list | local wrapping/filter layout | reason/status readability improved | Keep |
| Flight Logs | table/cards | responsive runtime flow | automated 390px PASS | Keep |
| Analysis/detail data | dense table | local horizontal scroll | unchanged | Intentional scroll |

Không chuyển mọi table thành generic card vì domain actions và density khác nhau.

## Card Density

Không card nào được loại hoặc gộp trong patch. Static review không đủ bằng chứng để thay đổi container
hierarchy ở các flow map/wizard lớn mà không có browser comparison.

## Copy Audit

| Location | Before | Problem | After |
|---|---|---|---|
| Landing/Admin shell | `dashboard` | thuật ngữ tiếng Anh không nhất quán | `trang tổng quan` |
| Template detail | `Snapshot phiên bản...` | thuật ngữ kỹ thuật | `Phiên bản ... lưu ...` |
| Template version | `chụp snapshot mới` | thuật ngữ kỹ thuật | `tạo bản lưu mới` |
| Template hidden state | chuỗi mojibake | không đọc được | tiếng Việt chuẩn |
| Admin report list/detail | `SPAM`, `MISLEADING_INFORMATION` | raw enum | nhãn tiếng Việt |
| Admin filter | `Mã lý do` | thiên về implementation | `Lý do` |

## AI-like Copy Removed

Không có câu nào được gắn nhãn “AI-like” chỉ dựa trên cảm tính. Patch tập trung vào lỗi có bằng chứng:
mojibake, raw enum, thuật ngữ kỹ thuật và terminology không nhất quán. Không thay disclaimer hoặc domain
message có ý nghĩa an toàn.

## Terminology

- Drone: `Drone`.
- Flight Plan: `Kế hoạch bay`.
- Template: `Mẫu kế hoạch` hoặc `mẫu` khi context rõ.
- Flight Log: `Nhật ký chuyến bay`.
- Analysis: `Phân tích`.
- Waypoint: `Điểm lộ trình`.
- POI: `Điểm nổi bật`.
- Dashboard: `Trang tổng quan`.
- Snapshot: `Bản lưu` hoặc `phiên bản` trong visible copy.

## Redundant UI

### Removed

- Không xóa component UI nào; import/runtime evidence chưa đủ để xóa an toàn.
- Export `getAdminLifecyclePresentation` không còn reference được loại sau khi admin status chuyển sang
  resolver tổng hợp.

### Merged

- Hai danh sách report reason lặp được đưa vào
  `report-reason-presentation.ts`, vẫn giữ riêng tập reason hợp lệ cho Template và Review.

### Kept

- Các domain status catalog vẫn tách riêng dù dùng chung `StatusBadge` vì publishing, moderation,
  processing và safety có semantics khác nhau.
- Mobile card/table representations được giữ riêng theo domain.

## Dead Components

Không xóa component. Static symbol scan có false-positive với Next route exports và shared primitives,
nên mọi component chưa chắc chắn được giữ. Chỉ dead export có reference count bằng 0 được loại.

## Shared Components

- `Button`: cập nhật responsive small size.
- `Input`/`Select`: cập nhật responsive compact size.
- `Textarea`: được tái sử dụng trong Flight Log và moderation forms.
- `StatusBadge`: cho phép nhãn dài wrap.
- `report-reason-presentation.ts`: shared domain presentation cho user report và admin moderation.

## Visual Consistency

- Buttons: canonical variants và responsive size.
- Inputs: shared Input/Select/Textarea được dùng thay control tự dựng trong phạm vi sửa.
- Cards: unchanged.
- Badges: readable labels, wrapping, moderation mapping.
- Alerts: unchanged.
- Dialogs: remove action dùng destructive intent; hide dùng caution.
- Uploaders: verifier PASS, không thay kiến trúc.
- Spacing/Typography/Icons/Radius: giữ token hiện có.
- Colors: moderation actions dùng semantic variants; không thêm raw color.

## Loading / Empty / Error

- Không thay loading/empty architecture.
- Report form bổ sung field-level ARIA association.
- Admin moderation mutation được reset khi mở command mới và có action label cụ thể.
- Raw backend reason code không còn hiển thị trong moderation list/detail.

## Accessibility

- Keyboard: Drone E2E PASS; full unit accessibility assertions PASS.
- Focus: full suite PASS, gồm regression focus từng flaky trước đó.
- ARIA: report form có `aria-invalid` và `aria-describedby`.
- Dialog: shared Dialog/AlertDialog giữ nguyên; remove dùng destructive intent.
- Tabs: source/unit review; manual browser chưa có.
- Forms: shared controls, visible labels và field errors.
- Touch: các control sửa đạt tối thiểu 44px trên mobile.
- 200% zoom: chưa thể kiểm tra do browser binding không khả dụng.

## Performance

- Không thay request/data-flow behavior.
- Map runtime E2E xác nhận request, resize, source và lifecycle counters trong giới hạn test.
- Flight Log polling dừng khi terminal; automated E2E PASS.
- Không thêm query, image loader hoặc network dependency.

## Before / After Screens

Không có screenshot manual vì browser binding không khả dụng. Playwright chỉ lưu screenshot/video theo
cấu hình test hoặc khi có failure; không dùng chúng để tuyên bố visual parity ở toàn bộ viewport.

## Core Flow Regression

### Flight Plan

Full Web tests PASS; API/Web build PASS.

### Wizard

Automated Chrome PASS: vào Route không submit sớm, quay lại/thay thời gian rồi trở lại Route hoạt động.

### Route Editor

Automated Chrome PASS: MapLibre lifecycle, search, preview, confirm, save và reload.

### Template Discovery

Unit tests PASS; browser QA chưa chạy.

### Template Use

Full unit suite PASS; browser QA chưa chạy.

### Drone/Battery

Automated Chrome PASS cho query, selection, form, archive, responsive và keyboard.

### Flight Logs

Automated Chrome PASS cho manual create, CSV upload/quarantine, detail actions và terminal polling.

### Admin

Moderation focused tests PASS; browser QA chưa chạy.

## Cross-user Regression

Full Web suite PASS, bao gồm Template cache/query/provider và navigation boundary tests hiện có. Patch
không chạm payload Template Use, Drone/Battery ownership, auth provider hoặc account cache keys; không
tái đưa Drone/Battery của template author vào flow consumer.

## Files Changed

- `apps/web/src/components/status/status-badge.tsx`: cho phép status text wrap.
- `apps/web/src/components/ui/button.tsx`: small touch target responsive.
- `apps/web/src/components/ui/form-controls.tsx`: compact control responsive.
- `apps/web/src/features/admin/components/admin-shell.tsx`: terminology.
- `apps/web/src/features/admin/components/admin-template-moderation-detail-page.tsx`: reason label.
- `apps/web/src/features/admin/components/admin-template-moderation-page.tsx`: semantic actions/forms/copy.
- `apps/web/src/features/admin/components/admin-ui.tsx`: unified admin status resolver.
- `apps/web/src/features/admin/status/admin-status-presentations.ts`: moderation presentations.
- `apps/web/src/features/errors/components/page-error-state.tsx`: localized dashboard action icon mapping.
- `apps/web/src/features/flight-logs/components/flight-log-detail-dialogs.tsx`: shared controls.
- `apps/web/src/features/flight-plan-templates/components/flight-plan-template-detail-page.tsx`: copy/mojibake.
- `apps/web/src/features/flight-plan-templates/components/flight-plan-template-discovery-filters.tsx`: touch target.
- `apps/web/src/features/flight-plan-templates/components/flight-plan-template-rating-panel.tsx`: mojibake.
- `apps/web/src/features/flight-plan-templates/components/flight-plan-template-report-dialog.tsx`: shared reasons/ARIA.
- `apps/web/src/features/flight-plan-templates/components/flight-plan-template-version-panel.tsx`: terminology.
- `apps/web/src/features/flight-plan-templates/report-reason-presentation.ts`: canonical reason mapping.
- `apps/web/src/features/flight-plans/components/battery-results.tsx`: touch target/focus ring.
- `apps/web/src/features/flight-plans/components/terrain-results.tsx`: touch target/focus ring.
- `apps/web/src/features/flight-plans/components/weather-results.tsx`: touch target.
- `apps/web/src/features/landing/components/landing-actions.tsx`: terminology.
- Mười test files tương ứng: regression assertions cho copy, ARIA, status và touch target.

`apps/web/next-env.d.ts` được Next.js tự đổi khi production build và tự trở lại nội dung HEAD khi dev
server chạy. File không còn trong final diff và không được tính là thay đổi sản phẩm.

## Deferred High-Risk Work

- Route editor/map/wizard decomposition; severity medium; deferred vì mixed state/lifecycle có blast radius
  lớn. Nên tách theo audit clean-code hiện có trong task riêng.
- Mobile map gesture/scroll redesign; severity high nếu 80% user dùng mobile; cần browser/device evidence.
- Navigation architecture mobile-first; severity high và mâu thuẫn desktop-first constitution; cần quyết
  định sản phẩm/tài liệu trước.
- Baseline verifier findings về motion/dialog/status; severity low-medium; cần task riêng để điều chỉnh
  allowlist hoặc component architecture, không trộn vào patch touch/copy.
- Full 360/430/tablet/200% visual pass; severity release-blocking cho kết luận mobile-first; browser bị chặn.

## Tests

| Group | Result |
|---|---|
| Shared UI | PASS |
| Button semantics | PASS |
| Forms | PASS |
| Dialogs | Focused tests PASS; static verifier baseline FAIL |
| Navigation | PASS |
| Mobile layout | Automated 390px PASS; remaining viewports blocked |
| Wizard | PASS |
| Templates | PASS unit; browser blocked |
| Drones | PASS unit + Chrome E2E |
| Flight Logs | PASS unit + Chrome E2E |
| Maps | PASS unit + Chrome E2E |
| Admin | PASS focused/unit; browser blocked |
| Accessibility | PASS automated assertions; manual/200% blocked |
| Account isolation | PASS existing suite |

## Browser QA

### 360x800

Manual browser: blocked. Không có automated exact-viewport evidence.

### 390x844

Automated real Chrome: PASS cho Wizard/Route Map, Drone/Battery và Flight Logs. Không phải physical
device hoặc manual QA.

### 430x932

Manual browser: blocked. Không có automated exact-viewport evidence.

### 768x1024

Manual browser: blocked.

### 1366x768

Manual browser: blocked. Map E2E có desktop evidence ở 1180x760, 1280x720 và 1440x900, không phải
đúng viewport 1366x768.

### 1920x1080

Manual browser: blocked.

### 200% zoom

Manual browser: blocked.

Phân loại evidence: automated Playwright dùng Chrome headless; không có manual browser, emulated touch
device, physical device hoặc screen-reader session.

## Validation

- Format: PASS (`pnpm format`, `pnpm format:check`).
- Lint: PASS (`pnpm lint`).
- Typecheck: PASS (`pnpm typecheck`).
- Web tests: PASS, 90 files / 643 tests.
- API build: PASS.
- Web production build: PASS, 23 static pages generated. Lần chạy root đầu gặp cache artifact
  `ENOTEMPTY` tại `.next/types`; sau khi di chuyển riêng `.next` generated ra thư mục tạm, chạy lại PASS.
- Automated runtime:
  - Drone Management: PASS, 1/1.
  - Flight Logs: PASS, 2/2.
  - Flight Plan Map/Wizard: PASS, 3/3.
- UI verifiers PASS: upload controls, visual consistency, button colors, no internal codes,
  form validation.
- UI verifier baseline FAIL, không phải regression: language scanner, motion exceptions,
  file-dropzone overlay allowlist, safety/map status mappings.
- `git diff --check`: PASS tại validation cuối.

## Acceptance Criteria 1-90

Ký hiệu: `[x]` đạt; `[~]` đạt một phần/giữ nguyên có bằng chứng; `[ ]` chưa xác minh.

1. [x] Shared Button variants identified.
2. [x] Same-size Buttons consistent theo responsive canonical size.
3. [x] Custom sizing exceptions documented.
4. [x] Input heights consistent.
5. [x] Select/Input aligned.
6. [x] Scoped icon/compact controls có hit area phù hợp.
7. [x] Scoped semantic button colors consistent.
8. [~] Patch không thêm raw colors; baseline safety/map findings còn lại.
9. [x] Existing Card conventions identified, không tạo convention cạnh tranh.
10. [x] Existing page-spacing conventions identified.
11. [~] Typography giữ canonical system; chưa manual visual pass toàn app.
12. [x] Moderation status/reason labels centralized đúng phạm vi.
13. [x] Upload verifier PASS.
14. [~] Dialog patterns dùng shared primitives; baseline dropzone verifier còn fail.
15. [x] Existing loading/empty/error tests PASS.
16. [x] Visible copy được static audit toàn source.
17. [x] Không rewrite theo cảm tính; technical/robotic candidates được ghi nhận.
18. [x] Technical helper/version copy được rút gọn trong scoped findings.
19. [x] Không thêm duplicate explanations.
20. [x] Dashboard/snapshot/reason terminology được chuẩn hóa trong scoped findings.
21. [x] Report reason enum không còn hiển thị trong scoped UI.
22. [x] Existing backend error presentation tests PASS.
23. [x] Domain error mapping giữ nguyên actionable behavior.
24. [x] Safety/legal meaning preserved.
25. [x] Moderation buttons dùng động từ cụ thể.
26. [x] Empty-state tests PASS, không phát hiện safe rewrite cần thiết.
27. [x] Moderation confirmation concise và nêu consequence.
28. [x] Success behavior giữ nguyên.
29. [x] Không thêm mẫu câu `Vui lòng` không cần thiết.
30. [x] Scoped Vietnamese copy/punctuation normalized.
31. [ ] 360x800 browser audit.
32. [x] 390x844 automated Chrome audit cho ba core flows.
33. [ ] 430x932 browser audit.
34. [ ] Tablet browser audit.
35. [~] Build/unit/desktop map regression PASS; manual desktop audit chưa có.
36. [ ] 200% zoom audit.
37. [~] Covered E2E flows không có overflow failure; toàn app chưa xác nhận.
38. [~] Shared primary actions đạt touch size; one-hand manual QA chưa có.
39. [x] Scoped touch targets đạt 44px.
40. [~] Automated keyboard flows PASS; hover-only toàn app chưa manual review.
41. [~] Form layout unit/E2E PASS ở covered flows.
42. [~] Dialog unit tests PASS; mobile browser QA chưa có.
43. [~] Drawer unit tests PASS; mobile browser QA chưa có.
44. [~] Tabs static/unit review; browser QA chưa có.
45. [~] Template filters static/unit review; browser QA chưa có.
46. [x] Route search Chrome E2E PASS.
47. [~] Table strategies documented; all-table browser QA chưa có.
48. [~] Cards static-reviewed; mobile density chưa manual QA.
49. [x] Route Map Chrome E2E PASS.
50. [~] Route controls runtime PASS; exact 360/430 overlap chưa kiểm tra.
51. [~] Map runtime PASS; physical touch/scroll trap chưa kiểm tra.
52. [x] Flight Log uploader E2E PASS, không phụ thuộc drag/drop.
53. [x] Status long text wrap regression test PASS.
54. [~] Keyboard E2E PASS ở Drone; mobile virtual keyboard chưa manual QA.
55. [~] Không thay sticky controls; browser overlap chưa kiểm tra toàn app.
56. [~] Existing fullscreen UI tests/build PASS; mobile viewport manual QA còn thiếu.
57. [~] Shared targets đạt 44px; thumb reach chưa manual QA.
58. [x] Scoped icon controls không còn tiny target.
59. [x] Remove destructive và hide caution hierarchy.
60. [ ] Manual mobile task completion end-to-end.
61. [x] Dead symbols audited với false-positive caveat.
62. [x] Genuine report-reason duplication identified.
63. [x] Report-reason duplication merged.
64. [x] Không xóa UI khi thiếu runtime evidence.
65. [x] Technical duplicate wording reduced.
66. [x] Không phát hiện redundant action đủ bằng chứng để xóa.
67. [~] Nested cards documented, không refactor mù.
68. [x] Scoped arbitrary control sizing reduced.
69. [x] High-risk refactors deferred/documented.
70. [x] Không tạo generic component lớn.
71. [x] Flight Plan tests/build PASS.
72. [x] Wizard unit + Chrome E2E PASS.
73. [x] Template Use cross-user tests PASS; payload không đổi.
74. [x] Route Map lifecycle Chrome E2E PASS.
75. [x] Restricted Zone existing test suite PASS.
76. [x] Analysis existing test suite PASS.
77. [x] Drone Management unit + Chrome E2E PASS.
78. [x] Flight Logs unit + Chrome E2E PASS.
79. [x] Template Discovery unit tests PASS.
80. [x] Saved/Used/Mine existing tests PASS.
81. [x] Ratings/Reviews existing tests PASS.
82. [x] Moderation focused tests PASS.
83. [x] Nearby/Similar existing tests PASS.
84. [x] Trending/Popular existing tests PASS.
85. [x] Auth/account cache isolation tests PASS.
86. [x] Admin auth boundary tests PASS.
87. [x] Automated accessibility regression assertions PASS.
88. [x] Web tests PASS, 643/643.
89. [x] API/Web production builds PASS.
90. [x] `git diff --check` phải PASS tại final validation.

## Git

- Không reset.
- Không revert.
- Không destructive clean.
- Không commit.
- Không push.
- Không tag.
- Generated `next-env.d.ts` không còn trong diff.

## Final Product Review

1. **Frontend hiện đã đồng nhất chưa?** Chưa hoàn toàn. Shared controls và scoped moderation/copy đã
   nhất quán hơn; baseline motion/dialog/status findings và visual QA toàn app còn lại.
2. **Button cùng semantic size đã bằng chiều cao chưa?** Có theo shared canonical variants; scoped
   compact exceptions đã được sửa.
3. **Input/Select/Form controls đã đồng nhất chưa?** Có trong shared primitives và scoped dialogs;
   toàn bộ browser visual pass chưa có.
4. **Có bao nhiêu UI/component dư thừa đã loại bỏ?** 0 component; 1 dead export bị loại.
5. **Duplicate frontend pattern quan trọng còn lại?** Các component lớn Route Editor/Map/Wizard và
   Admin Safety Rule vẫn cần decomposition theo audit clean-code riêng.
6. **Text nào trước đây đọc giống AI đã viết lại?** Không gắn nhãn AI-like khi thiếu bằng chứng. Đã
   thay raw enum, mojibake và thuật ngữ kỹ thuật `snapshot` bằng copy sản phẩm tự nhiên hơn.
7. **Page nào vẫn overflow ở 360px?** Chưa thể trả lời chắc chắn vì 360px browser audit bị chặn.
8. **Action quan trọng nào còn khó dùng một tay?** Chưa thể xác nhận map gestures, long-form CTA và
   admin actions trên thiết bị thật; scoped compact controls đã đạt 44px.
9. **Page desktop tốt nhưng mobile chưa production-ready?** Template Discovery/Use, Restricted Zone,
   Admin và các map-heavy screens chưa có đủ 360/430/200% evidence.
10. **Nếu 80% người dùng dùng điện thoại, frontend đã đủ tốt để ship chưa? `NO`.** Blockers:
    thiếu browser/device QA ở 360x800 và 430x932; thiếu tablet/200% zoom; chưa xác minh virtual keyboard,
    touch gesture, one-hand reach và overflow trên toàn bộ 29 pages; mobile-first priority còn mâu thuẫn
    với desktop-first constitution.
