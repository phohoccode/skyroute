# SkyRoute UI Icon Audit

## 1. Nguyên tắc

- Icon chỉ được dùng khi giúp nhận diện hành động, trạng thái hoặc nhóm dữ liệu nhanh hơn.
- Lucide React là thư viện icon duy nhất. Biểu đồ SVG pin và địa hình là trực quan hóa dữ liệu,
  không phải icon thay thế Lucide.
- Nút có text giữ text nhìn thấy; icon là decorative và dùng `aria-hidden="true"`.
- Nút chỉ có icon phải có accessible name, focus-visible rõ và target tối thiểu 44 px.
- Trạng thái dùng `StatusBadge` cùng typed presentation map; không ghép icon trạng thái cục bộ.
- Không thêm icon vào form label, dữ liệu table, helper text hoặc heading khi text đã đủ rõ.

Baseline source audit: 29 route/error surfaces, 66 feature/shared component files, 220 lần render
Lucide thuộc 65 icon. Không có Lucide icon nào thiếu `aria-hidden`. Có hai SVG nội tuyến, đều là
biểu đồ dữ liệu có accessible label.

## 2. Icon mapping chuẩn

| Nghiệp vụ | Icon |
| --- | --- |
| Thêm / tạo | `Plus` |
| Sửa | `Pencil` |
| Xóa | `Trash2`; `Minus` chỉ dùng cho bỏ điểm khỏi danh sách lộ trình |
| Quay lại / tiếp tục | `ArrowLeft` / `ArrowRight` |
| Lưu | `Save` |
| Upload / import / download | `Upload` / `FileUp` / `Download` |
| Làm mới / thử lại | `RefreshCw` |
| Tìm kiếm / đặt lại bộ lọc | `Search` / `RotateCcw` |
| Chọn điểm trên bản đồ / tọa độ thủ công | `MapPin` / `ListPlus` |
| HOME / lộ trình | `House` / `Route` |
| Xem / báo cáo | `Eye` / `FileText` |
| Khóa / mở khóa / lưu trữ | `Lock` / `LockOpen` / `Archive` |
| Phát hành / tạo phiên bản | `Send` / `CopyPlus` |
| Định vị / vừa khung | `LocateFixed` / `Focus` |
| Hoàn tác / làm lại | `Undo2` / `Redo2` |

Các icon trạng thái được quyết định bởi presentation map hiện có, không dùng bảng action này.

## 3. Những nơi giữ nguyên không thêm icon

- Label form thông thường, đơn vị, mô tả và validation: text đã là tín hiệu chính xác nhất.
- Wizard step và tab Map/Điểm hành trình: số bước và label đã đủ rõ, thêm icon sẽ lặp semantic.
- Table cell dữ liệu, metadata và metric card: icon lặp theo từng dòng làm giảm khả năng quét.
- Nút Đóng/Hủy có text trong dialog: vị trí và wording đã rõ; close icon-only thuộc shared dialog.
- Primary submit duy nhất trong form auth và form dữ liệu: label mô tả đủ hành động.
- Heading nhỏ trong report: chỉ giữ icon ở các nhóm pin, thời tiết, địa hình và hạn chế cần quét nhanh.

## 4. P0 accessibility issues

| Route/component | Element | Hiện trạng | Vấn đề | Đề xuất | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| Battery results | Focus timeline point | Icon-only, 32 px | Touch target nhỏ | Tăng lên 44 px, giữ `aria-label` | Đã sửa |
| Terrain results | Focus terrain sample | Icon-only, 32 px | Target nhỏ; accessible-name contract không trực tiếp | Thêm `aria-label`, tăng 44 px | Đã sửa |

## 5. P1 action clarity

| Route/component | Element | Hiện trạng | Vấn đề | Đề xuất | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| Flight Plan route toolbar | Hai cách thêm waypoint | `Thêm trên bản đồ` / `Thêm điểm hành trình` | Wording gần nhau | `Chọn điểm trên bản đồ` / `Nhập tọa độ thủ công`; dùng `MapPin` / `ListPlus` | Đã sửa |
| Admin user actions | Khóa, mở khóa, lưu trữ | Text-only trong một số view | Action nhạy cảm khó quét và không nhất quán | Dùng `Lock`, `LockOpen`, `Archive` | Đã sửa |
| Admin version lifecycle | Tạo phiên bản, lưu trữ | Text-only ở một số detail view | Không nhất quán với Safety Rule | Dùng `CopyPlus`, `Archive` | Đã sửa |
| Flight Plan actions | Chỉnh sửa, report, vị trí | Một số action text-only | Không nhất quán với list/map actions | Dùng `Pencil`, `FileText`, `MapPin` | Đã sửa |
| Error/retry | Retry dùng chung | Một số action text-only | Không nhất quán với retry state khác | Dùng `RefreshCw` | Đã sửa |

## 6. P2 consistency improvements

- Navigation đang dùng một registry typed; icon 16 px, decorative, active state có `aria-current`.
- Search field dùng `Search`; reset filter dùng `RotateCcw`; không cần icon trong từng filter label.
- Loading dùng `LoaderCircle` kèm text; empty/error dùng một icon semantic, không dùng icon quá lớn.
- Dialog/sheet close icon-only đã có accessible label và target 44 px.
- P2 không ảnh hưởng hiểu biết hoặc accessibility được giữ nguyên để tránh visual noise.

## 7. Public/Auth

Landing, đăng nhập, đăng ký, 403, 404 và generic error đã được kiểm tra. Brand, action đăng
nhập/đăng ký, disclaimer và error state có icon semantic phù hợp. Input auth giữ icon email/mật
khẩu theo pattern chung; các input khác không được bổ sung icon.

## 8. Workspace

Dashboard, Drone/Pin, Nhật ký chuyến bay và Cài đặt bảo mật đã được kiểm tra. CRUD action quan
trọng đã có icon ở toolbar/row action; badge trạng thái dùng shared presentation. Không thêm icon
vào metric, form field và table cell đơn giản.

## 9. Flight planning

List, wizard, route editor, map control và report đã được kiểm tra. HOME dùng `House`; waypoint
dùng `MapPin`; reorder dùng `MoveUp`/`MoveDown`; delete có text và icon. Hai action tạo waypoint
cần wording phân biệt rõ mode click bản đồ với nhập tọa độ thủ công.

## 10. Analysis/report

Pin, thời tiết, địa hình, khu vực hạn chế và phân tích có icon section/status khi giúp phân nhóm.
Metric card không được gắn icon hàng loạt. Retry và provider failure luôn có text hành động, không
chỉ dùng spinner hoặc màu.

## 11. Admin

Users, Drone Models, Restricted Zones/geometry editor, Safety Rules, Audit và Operations đã được
kiểm tra. Toolbar geometry dùng bộ icon mode/undo/redo/fit nhất quán. Các lifecycle action nhạy cảm
cần đồng bộ icon giữa list và detail; không thêm icon vào từng cell của bảng.

## 12. Shared UI

Sidebar, header, dialog, sheet, upload control, status badge, loading skeleton và error state đã
được kiểm tra. Shared primitives chịu trách nhiệm cho close, upload, pending và status icon; feature
không tạo wrapper icon mới.

## 13. Mobile/responsive findings

- Hai control chọn mẫu dữ liệu 32 px là vấn đề trực tiếp ở touch viewport và phải tăng lên 44 px.
- Text button vẫn được giữ trên mobile; không chuyển action phức tạp thành icon-only.
- Các nhóm action dùng wrap/stack hiện có; icon 16 px không làm tăng chiều rộng đáng kể.
- Cần kiểm tra lại 1440x900, 1280x720, 1024x768, 768x1024, 390x844, 360x800 và 200% zoom sau sửa.

## 14. Changes implemented

- Phân biệt rõ `Chọn điểm trên bản đồ` với `Nhập tọa độ thủ công`; handler và mode không đổi.
- Nâng icon-only map/data control và geometry coordinate control lên target tối thiểu 44 px.
- Bổ sung accessible `aria-label` trực tiếp cho control tập trung mẫu địa hình.
- Đồng bộ icon lifecycle cho Admin Users, Drone Models và Restricted Zones.
- Đồng bộ icon chỉnh sửa, xem report/vị trí, xem chi tiết, xem tất cả và retry ở các surface
  Flight Plan, Flight Log, Dashboard, Admin và global error.
- Giữ text nhìn thấy cho mọi action; toàn bộ icon mới dùng `aria-hidden="true"`.
- Cập nhật motion allowlist theo scope cho hai callback MapLibre một lần tại geometry editor; không
  thêm animation loop hoặc thay đổi reduced-motion behavior.
- Sau thay đổi: 246 lần render Lucide thuộc 69 icon; static TypeScript audit không phát hiện Lucide
  icon thiếu `aria-hidden`.

## 15. Deferred items

- Không thêm icon cho các vị trí text đã đủ rõ được liệt kê ở mục 3.
- Không thay đổi status map, navigation registry hoặc UI architecture vì audit không phát hiện lỗi.
- Screen-reader, touch vật lý và rendering MapLibre thật cần manual QA trước release.

## 16. Validation results

- `pnpm format`: pass.
- `pnpm format:check`: pass.
- `pnpm lint`: pass.
- `pnpm typecheck`: pass cho API và Web.
- Focused icon/accessibility regressions: 7 test files, 46 tests pass.
- `pnpm --filter @skyroute/web test`: 59 test files, 286 tests pass. Lần chạy đầu phát hiện
  assertion cũ về auth illustration; test được cập nhật để kiểm tra capability icon hiện tại.
- `pnpm --filter @skyroute/web build`: pass; 25 application routes được build.
- `pnpm verify:ui-language-vi`: pass, 152 source files, 0 source/production violation.
- `pnpm verify:ui-motion`: pass, 10 focused test files/61 tests và 7 production route smoke checks.
- `pnpm verify:ui-status-badges`: pass, 11 test files/69 tests và 7 production route smoke checks.
- `pnpm verify:restricted-zone-geometry-editor`: pass, 8 test files/47 tests, production build và
  client bundle scan.
- `pnpm verify:m14-accessibility-planner`: pass, API/Web build, 6 test files/35 tests và route smoke.
- Static dialog/upload architecture audits: pass.
- Interactive browser backend không khả dụng trong phiên kiểm tra. Chưa xác minh trực quan các
  viewport, 200% zoom, keyboard focus ring, screen reader, touch vật lý hoặc MapLibre WebGL; các
  mục này vẫn là manual release QA, không được coi là đã pass từ static/unit tests.
