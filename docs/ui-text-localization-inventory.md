# Inventory chuẩn hóa nội dung giao diện tiếng Việt

## Phạm vi và phương pháp

Inventory được lập trước khi chuyển đổi bằng cách quét AST trên toàn bộ `apps/web/src`, đối chiếu
với `apps/web/test`, `apps/web/public` và các message tại `apps/api/src` có thể đi tới UI. Bộ quét
thu thập JSX text, nhãn accessibility, placeholder, title, description, validation và các registry
trình bày. Chuỗi kỹ thuật được phân loại riêng, không tự động coi mọi literal tiếng Anh là UI.

### Kết quả trước chuyển đổi

- Frontend source đã quét: **122 file**.
- File/component có ứng viên text UI: **59 file**.
- Lần xuất hiện ứng viên: **1.119**.
- Ứng viên duy nhất trước khi loại ngoại lệ kỹ thuật: **838**.
- Public asset: một ảnh raster không có source text có thể chỉnh sửa; không phát hiện manifest/JSON/SVG có text.

| ID | Route/Feature | File/phạm vi | Text tiếng Anh | Loại | Cần dịch | Bản dịch đề xuất | Ghi chú |
| -- | ------------- | ------------- | --------------- | ---- | -------- | ---------------- | ------- |
| UI-001 | Landing | `app/page.tsx`, `features/landing/**` | Hero, workflow, CTA, disclaimer, footer | Landing content, Disclaimer, Metadata | Có | Nội dung giới thiệu và giới hạn trách nhiệm bằng tiếng Việt | Giữ SkyRoute, READY, NOTAM |
| UI-002 | Auth | `app/login`, `app/register`, `features/auth/**`, settings security | Sign in, Register, password/session/error states | Form, Validation, Error, Accessibility | Có | Đăng nhập, Đăng ký, Mật khẩu và thông báo phiên | Giữ Email, API error code |
| UI-003 | Navigation/Shell | `features/navigation/**`, shared shell | Home, Dashboard, Flight Plans, Sign out | Navigation, Button, Accessibility | Có | Trang chủ, Tổng quan, Kế hoạch bay, Đăng xuất | Không đổi route/role |
| UI-004 | Dashboard | `features/dashboard/**` | Recent plans, quick actions, alerts, empty/loading/error | Heading, Card, Status, Empty state | Có | Kế hoạch gần đây, thao tác nhanh và cảnh báo | Enum chỉ dịch ở presentation |
| UI-005 | Drones/Batteries | `features/drones/**` | Forms, specifications, archive, health/capacity | Form, Table/card, Dialog, Validation | Có | Drone, pin, thông số, sức khỏe và lưu trữ | Giữ model, mAh, m/s |
| UI-006 | Flight Plans/Planner | `features/flight-plans/**` | Wizard, route editor, map, analysis, save/conflict states | Map/planner, Validation, Status, Accessibility | Có | Trình lập kế hoạch, lộ trình, điểm hành trình | Không đổi state/submit flow |
| UI-007 | Risk report | report, battery/weather/terrain/restricted-zone results | Findings, blockers, confidence, provenance, disclaimer | Report, Status, Disclaimer | Có | Phát hiện, vấn đề chặn, mức tin cậy và nguồn dữ liệu | Không dịch provider/rule data |
| UI-008 | Flight Logs | `features/flight-logs/**` | Upload, scan, processing, quality, predicted/actual | Form, Status, Error, Table/card | Có | Tải CSV, quét bảo mật, xử lý và so sánh | Giữ CSV, MIME, filename |
| UI-009 | Admin | `features/admin/**`, admin routes | Users, models, zones, rules, audit, providers/operations | Admin, Dialog, Form, Status, Table | Có | Quản trị người dùng, mẫu drone, vùng, quy tắc, kiểm toán | Không dịch entity data/audit code |
| UI-010 | Error pages | global/route/not-found/forbidden and shared errors | Forbidden, Not found, retry/back/support reference | Error, Action, Accessibility | Có | Không có quyền, Không tìm thấy, Thử lại | Giữ HTTP status/reference ID |
| UI-011 | Shared states | skeletons, boundaries, providers | Loading, map fallback, validation summary | Loading, Error, Accessibility | Có | Đang tải và hướng dẫn xử lý lỗi | Không dịch log nội bộ |
| UI-012 | Backend messages | API error envelope, findings, provider/admin status | User-facing exception/finding/provider messages | Backend-provided message | Có chọn lọc | Map stable code ở frontend; dịch message bắt buộc hiển thị | Không đổi error code/envelope |
| UI-013 | Date/time | dashboard, plans, logs, reports, admin, weather/map | locale `en` hoặc locale mặc định | Date/time | Có | Dùng helper locale `vi-VN` | Giữ timezone hiện tại |
| UI-014 | Static assets | `apps/web/public/**` | Hero raster | Asset/static content | Không | Giữ nguyên | Không có source chữ chỉnh sửa được |

## Phân bố ứng viên trước chuyển đổi

| Feature | File có ứng viên | Lần xuất hiện | Chuỗi ứng viên duy nhất |
| ------- | --------------: | ------------: | ---------------------: |
| Landing | 3 | 49 | 44 |
| Auth | 7 | 22 | 18 |
| Navigation/Shell | 3 | 28 | 27 |
| Dashboard | 1 | 28 | 27 |
| Drones/Batteries | 2 | 81 | 63 |
| Flight Logs | 2 | 129 | 114 |
| Flight Planner/Report | 13 | 323 | 288 |
| Admin | 20 | 429 | 307 |
| Error pages | 3 | 21 | 16 |
| Shared/Accessibility và khác | 5 | 9 | 9 |

## Ngoại lệ giữ nguyên

- Thương hiệu/công nghệ: SkyRoute, DJI, MapLibre, MySQL, Redis, BullMQ, MinIO, ClamAV.
- Định dạng/giao thức: CSV, API, URL, JWT, HTTP, JSON, GeoJSON, SRID, UUID, SHA-256, MIME, S3, NOTAM.
- Dữ liệu: provider, model drone, email, filename, route, reference ID và nội dung do Admin nhập.
- Mã: API error code, audit action, queue/job name, database enum và state machine value.
- Đơn vị: m, km, m/s, km/h, mAh, Wh, °C, %, byte, m².

## Kết quả sau chuyển đổi

- **125 file frontend source** được source verifier quét sau khi bổ sung content/helper mới.
- **59 file/component có ứng viên UI ban đầu** đã được rà soát theo feature.
- **838 ứng viên duy nhất ban đầu** đã được phân loại thành nội dung cần dịch, dữ liệu người dùng
  hoặc ngoại lệ kỹ thuật.
- **0 cụm tiếng Anh UI đã biết còn sót** trong source và production output.
- **10 smoke check production** bao phủ landing, login, register, dashboard, Flight Plans,
  Flight Logs, Admin, 403, 404 và map fallback.
- **17 ngoại lệ exact-text** có lý do; không có ngoại lệ theo toàn bộ file, thư mục hoặc mọi chuỗi
  ASCII.
- Frontend regression sau chuyển đổi: **44 file test, 174 test**.

Các enum và error code vẫn giữ nguyên trong API/database. Lớp presentation ánh xạ chúng sang nhãn
tiếng Việt; ví dụ `ACTIVE` thành “Đang hoạt động”, `SCAN_FAILED` thành “Quét bảo mật thất bại” và
`READY` thành “Sẵn sàng”.
