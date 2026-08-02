# SkyRoute Frontend Internal Code Presentation Audit

## 1. Phạm vi

Audit bao phủ toàn bộ `apps/web/src`, các contract frontend tương ứng và catalog enum/code trong
`apps/api/src`. Trọng tâm là text node, badge, bảng, select, dialog, toast, alert, error state,
tooltip, nội dung hỗ trợ trình đọc màn hình và báo cáo in. Backend tiếp tục trả machine-readable
code; audit không đổi nghiệp vụ, quyền truy cập, severity, trạng thái hoặc kết quả phân tích.

## 2. Quy tắc phân biệt code và nội dung người dùng

- Enum, reason code, failure code, stage, provider key, queue key và tên field nội bộ phải qua
  presentation mapping trước khi render.
- Tên do người dùng hoặc Admin nhập, mã định danh nghiệp vụ, tên tệp, phiên bản, checksum rút gọn,
  URL attribution và tên dataset là dữ liệu cần nhận biết nên được giữ nguyên.
- Frontend dùng code làm key logic; nội dung tiếng Việt chỉ là presentation value.
- Không dịch máy bằng cách thay `_` bằng khoảng trắng và không dùng raw backend message làm fallback.

## 3. Catalog mã nội bộ

Các bảng dưới đây là inventory theo contract family. Danh sách exact và type-safe nằm trong các
presentation source được nêu ở cột Consumer.

| Domain | Code | Label tiếng Việt | Description | Next action | Consumer |
| --- | --- | --- | --- | --- | --- |
| Auth | `INVALID_CREDENTIALS` | Email hoặc mật khẩu không đúng | Không lộ chi tiết credential | Kiểm tra và thử lại | `auth-error-messages.ts` |
| Auth | `ACCOUNT_LOCKED`, `ACCOUNT_ARCHIVED` | Tài khoản bị khóa / đã lưu trữ | Trạng thái tài khoản không cho đăng nhập | Liên hệ quản trị viên | `auth-error-messages.ts` |
| Auth | `INVALID_ACCESS_TOKEN`, `AUTHENTICATION_REQUIRED` | Phiên đã hết hạn | Session không còn hợp lệ | Đăng nhập lại | `auth-error-messages.ts` |
| Auth | `INVALID_CURRENT_PASSWORD`, `PASSWORD_REUSE_NOT_ALLOWED` | Mật khẩu hiện tại sai / mật khẩu mới bị trùng | Lỗi đổi mật khẩu | Sửa trường tương ứng | `auth-error-messages.ts` |
| Flight plan | `DRAFT`, `ANALYZING`, `ANALYZED`, `READY`, `OUTDATED`, `ARCHIVED` | Nháp, Đang phân tích, Đã phân tích, Sẵn sàng, Đã cũ, Đã lưu trữ | Vòng đời kế hoạch | Hành động theo trạng thái | `status-presentations.ts` |
| Analysis | 15 stage từ `QUEUED` đến `COMPLETED`/`FAILED` | Tiêu đề và mô tả tiến trình tiếng Việt | Tiến độ worker | Chờ, xem lỗi hoặc thử lại | `analysis-presentations.ts` |
| Analysis | 15 `readyEligibility` reason | Lý do chưa thể đánh dấu sẵn sàng | Điều kiện READY chưa đạt | Kiểm tra dữ liệu/phát hiện và phân tích lại | `analysis-presentations.ts` |
| Analysis | `ANALYSIS_*`, `WEATHER_*`, `ELEVATION_*`, `RESTRICTED_ZONE_*` failure | Thông báo lỗi theo domain | Không hiển thị raw provider/backend failure | Thử lại hoặc sửa dữ liệu | `domain-messages.ts` |
| Finding | Battery, weather, terrain, restricted-zone và safety finding codes | Tiêu đề + khuyến nghị theo finding | Giải thích phát hiện bằng ngôn ngữ người dùng | Xem route/điều kiện và xử lý | `domain-messages.ts` |
| Weather | `CLEAR`, `CLOUDY`, `FOG`, `RAIN`, `SNOW`, `THUNDERSTORM` | Trời quang, Nhiều mây, Sương mù, Mưa, Tuyết, Dông | Điều kiện thời tiết | Xem mẫu và cảnh báo | `weather-format.ts` |
| Weather | Hướng `N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW` | B, ĐB, Đ, ĐN, N, TN, T, TB | Hướng gió theo tiếng Việt | Đối chiếu giới hạn drone | `weather-format.ts` |
| Provider | `OPEN_METEO`, `RESTRICTED_ZONES` | Open-Meteo / Dữ liệu khu vực hạn chế của SkyRoute | Tên nguồn dữ liệu | Xem attribution/freshness | `analysis-presentations.ts` |
| Terrain | `ELLIPSOID`, `MSL`, `PROVIDER_DEFINED`, `UNKNOWN` | Nhãn mốc độ cao đầy đủ | Mốc tham chiếu độ cao | Kiểm tra chất lượng dữ liệu | `analysis-presentations.ts` |
| Battery | `climb`, `payload`, `temperature`, `wind` | Leo cao, Tải trọng, Nhiệt độ, Gió | Hệ số ước tính pin | Xem giả định và biên ước tính | `domain-messages.ts` |
| Flight log | Quality/source/processing/scan/metric statuses | Trạng thái nhật ký tiếng Việt | Trạng thái xử lý và bảo mật | Xác nhận, thử lại hoặc kiểm tra tệp | `status-presentations.ts` |
| Flight log | 9 quality reason codes | Lý do chất lượng dữ liệu | Không hiển thị reason code | Xác nhận hoặc kiểm tra dữ liệu | `status-presentations.ts` |
| Flight log | 28 `CSV_*` issue codes | Lỗi CSV cụ thể bằng tiếng Việt | Validation tệp | Sửa tệp theo lỗi | `status-presentations.ts` |
| Restricted zone | `DEMO`, `UNKNOWN` data quality | Dữ liệu minh họa / Chưa xác định chất lượng | Chất lượng nguồn vùng hạn chế | Không dựa tuyệt đối vào dữ liệu | `analysis-presentations.ts` |
| Safety rule | Category/type/evaluator codes | Nhóm, loại và điều kiện đánh giá tiếng Việt | Cấu hình quy tắc Admin | Kiểm tra trước khi publish | `admin-code-presentations.ts` |
| Admin user | `ACTIVE`, `LOCKED`, `ARCHIVED` | Đang hoạt động, Đã khóa, Đã lưu trữ | Trạng thái tài khoản | Khóa, mở khóa hoặc lưu trữ | `admin-status-presentations.ts` |
| Admin lifecycle | `DRAFT`, `ACTIVE`, `ARCHIVED` | Nháp, Đang hoạt động, Đã lưu trữ | Vòng đời model/zone/rule | Chỉnh sửa, publish, tạo phiên bản | `admin-status-presentations.ts` |
| Admin API | `ADMIN_*`, `DRONE_MODEL_*`, `RESTRICTED_ZONE_*`, `SAFETY_RULE_*` errors | Thông báo hành động an toàn | Conflict, validation hoặc audit failure | Làm mới/sửa dữ liệu/thử lại | `admin-api.ts` |
| Operations | Component, queue, readiness, alert, runbook và runtime error codes | Nhãn vận hành dễ đọc | Trạng thái hệ thống | Mở chi tiết kỹ thuật/runbook | `admin-code-presentations.ts` |
| Audit | `changedFields` keys | Tên trường nghiệp vụ tiếng Việt | Tóm tắt thay đổi | Mở detail để xem before/after | `admin-code-presentations.ts` |

## 4. Authentication

Auth forms và provider tiếp tục phân nhánh bằng API error code. Người dùng chỉ nhận thông báo đã
allowlist cùng hành động tiếp theo; validation field vẫn do Zod/RHF cung cấp. Token, raw response,
stack trace và backend message không được render.

## 5. Flight plans

Plan status, analysis status, route completeness và report applicability dùng domain status
presentation. Route diagnostics dùng message catalog. Không thay đổi guard, transition hoặc logic
READY/blocked.

## 6. Analysis

`analysis-presentations.ts` là nguồn tập trung mới cho progress stage, readiness reason, provider,
restricted-zone data quality, vertical datum và disclaimer. Report render readiness reasons bằng
`ul/li`; finding dùng title và recommendation đã mapping. Unknown finding không dùng message do
backend gửi làm fallback.

## 7. Safety

Safety status/severity tiếp tục dùng status presentation hiện có. Finding code được giữ cho xử lý
logic nhưng không xuất hiện trong USER report/map. Admin rule category, type và evaluator có label
riêng; rule code và reason code do Admin cấu hình vẫn là identifier nghiệp vụ.

## 8. Weather/terrain/providers

Weather condition và hướng la bàn đã được Việt hóa. Provider key, source, vertical datum và data
quality đi qua mapper; Open-Meteo được giữ đúng tên riêng. Attribution URL, license, dataset và số
liệu kỹ thuật vẫn giữ nguyên vì là dữ liệu nguồn cần đối chiếu.

## 9. Drone và pin

Lifecycle, nguồn thông số pin và battery findings đã có presentation theo domain. Unknown factor,
finding hoặc assumption dùng nội dung an toàn, không echo raw key/message.

## 10. Restricted zones

USER view nhận finding/recommendation/data-quality đã mapping. Admin vẫn thấy code, version, source
và source reference vì đây là định danh quản trị. Validation issue hiển thị câu tiếng Việt và không
gắn raw validation code ở đầu thông báo.

## 11. Admin

User/model/zone/rule lifecycle dùng status badge catalog. Safety rule category/type/evaluator và
audit changed field dùng mapper. API conflict và validation dùng allowlist trong `admin-api.ts`;
unknown error dùng fallback chung thay vì raw backend message.

## 12. Operations

Operations hiển thị tên thành phần, queue, readiness, alert, runbook và runtime error qua
`admin-code-presentations.ts`. Dynamic provider/restricted-zone component keys được nhận diện theo
prefix ổn định. Raw code chỉ nằm trong `details` đóng mặc định và có nhãn `Mã kỹ thuật`.

## 13. Audit logs

Action/entity/result/status đã dùng presentation hiện có. `changedFields` được đổi sang nhãn dễ đọc;
giá trị redacted hiển thị `Đã ẩn`. Before/after JSON và action/entity identifier vẫn có trong detail
Admin vì là bằng chứng kiểm toán có chủ ý, không xuất hiện trên USER surfaces.

## 14. Presentation architecture

- Shared status: `components/status` và `content/vi/common.ts`.
- Cross-analysis copy/error: `content/vi/domain-messages.ts`.
- Flight-plan analysis metadata: `features/flight-plans/analysis-presentations.ts`.
- Flight-log status/reasons/CSV: `features/flight-logs/status-presentations.ts`.
- Admin technical/domain labels: `features/admin/presentation/admin-code-presentations.ts`.
- API error code vẫn được parse tại typed client; component chỉ gọi mapper.

Không gom mọi mapping vào một global dictionary và không duplicate parsing trong consumer.

## 15. Unknown-code fallback

Unknown status, finding, recommendation, provider, stage, readiness reason, metric, CSV issue,
quality reason, failure, component, queue, rule metadata và audit field đều có fallback tiếng Việt.
Fallback không chứa input code hoặc raw backend message và không làm render crash.

## 16. Technical details cho ADMIN

Operations cho phép Admin mở `<details>` có summary `Chi tiết kỹ thuật`; code được ghi rõ bằng nhãn
`Mã kỹ thuật`. Vùng đóng mặc định, tách khỏi thông báo hành động chính. Rule/zone code, audit action,
version và source reference là identifier nghiệp vụ/kiểm toán nên được hiển thị tại màn hình Admin.

## 17. Tests

- `internal-code-presentations.spec.ts`: completeness cho stage/readiness/CSV và unknown fallback.
- `flight-plan-report-presentation.spec.tsx`: report không render raw reason, finding, provider hoặc
  backend disclaimer.
- `flight-log-pages.spec.tsx`: failure diagnostic và CSV issue không lọt raw code/message.
- `admin-audit-status.spec.tsx`: operations dùng presentation; technical code chỉ ở detail ẩn.
- Existing status, auth, weather, terrain, route, dialog, toast, accessibility và language tests tiếp
  tục bảo vệ các consumer còn lại.
- `verify-no-internal-codes-in-ui.mjs` scan source và chặn 10 raw-render pattern có rủi ro, đồng thời
  yêu cầu ba catalog/fallback trọng yếu tồn tại. Regex verifier chỉ là lớp bổ sung cho component tests.

| Lệnh | Kết quả |
| --- | --- |
| `pnpm format` | Pass |
| `pnpm format:check` | Pass |
| `pnpm lint` | Pass, không warning |
| `pnpm typecheck` | Pass cho API, Web, API tests và scripts |
| `pnpm --filter @skyroute/web test` | Pass: 69 file, 391 test |
| `pnpm --filter @skyroute/web verify:no-internal-codes` | Pass: 167 source file, 10 pattern, 3 catalog |
| `pnpm --filter @skyroute/web verify:ui-language-vi` | Pass: 167 source file, 0 source/production violation, 10 smoke check |
| `pnpm --filter @skyroute/web build` | Pass: 18 static page được tạo |
| `pnpm build` | Pass cho NestJS API và Next.js Web với build directory biệt lập |

Lần chạy root build đầu tiên sau web build gặp `ENOTEMPTY` tại `.next/types` vì Next dev server hiện
có đang dùng cùng build directory. Chạy lại bằng `SKYROUTE_NEXT_DIST_DIR` biệt lập đã pass; đây không
phải lỗi TypeScript hoặc compile. Không dừng hay thay đổi dev server của người dùng.

## 18. Manual QA

Component tests bao phủ auth/error, plan/report, analysis states, weather/terrain, flight log và Admin
operations ở DOM/accessibility layer. HTTP smoke trên Next dev server hiện có trả `200` cho 15 route:
`/`, `/login`, `/register`, `/dashboard`, `/flight-plans`, `/flight-plans/new`, `/drones`,
`/flight-logs`, `/settings/security`, `/admin`, `/admin/users`, `/admin/drone-models`,
`/admin/restricted-zones`, `/admin/safety-rules` và `/admin/audit`.

Browser runtime của phiên audit không cung cấp browser binding. Vì vậy chưa thể xác minh trực tiếp
1440x900, 1280x720, 1024x768, 768x1024, 390x844, 360x800, 200% zoom, keyboard flow, screen reader
và print preview. Đây là blocker môi trường được ghi nhận rõ; không suy diễn manual QA từ jsdom hoặc
HTTP smoke. Khi có browser, cần chạy lại checklist Auth, Flight Plan, Analysis, Report và Admin ở
các viewport trên, đồng thời tìm raw uppercase snake case trong text, accessibility tree và bản in.

## 19. Mã còn lại có chủ ý

| Giá trị giữ nguyên | Lý do |
| --- | --- |
| SkyRoute, Open-Meteo, MySQL, Redis, API | Tên riêng hoặc thuật ngữ sản phẩm/hạ tầng quen thuộc |
| Mã Safety Rule, Restricted Zone | Identifier nghiệp vụ do Admin nhập và cần đối chiếu |
| Audit action/entity code trong detail | Bằng chứng kỹ thuật dành riêng cho Admin |
| Version, revision, policy version | Dữ liệu quản trị/versioning cần chính xác |
| Tên file, tên dataset, source reference | Dữ liệu nguồn do người dùng/Admin/provider cung cấp |
| Attribution/license URL | Thông tin pháp lý và nguồn dữ liệu |
| Checksum prefix | Định danh kiểm tra tệp đã rút gọn, không phải secret |
| Đơn vị SI, tọa độ, timestamp | Dữ liệu kỹ thuật cần giữ nguyên nghĩa |
| JSON before/after trong Audit detail | Dữ liệu kiểm toán có chủ ý, đã qua redaction backend/frontend |
