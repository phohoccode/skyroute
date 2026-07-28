# Inventory hộp thoại giao diện

> Audit ngày 28/07/2026. Inventory tính theo call site/component hiển thị; một call site có thể phục vụ nhiều biến thể hành động.

| Feature | Route | Component | Loại dialog | Shared/custom | Portal | Overlay | Responsive | Focus | Mutation | Vấn đề |
| ------- | ----- | --------- | ----------- | ------------- | ------ | ------- | ---------- | ----- | -------- | ------ |
| Điều hướng Workspace | Toàn bộ `/dashboard`, `/flight-plans`, `/drones`, `/flight-logs`, `/settings/*` | `AppShell` mobile navigation | Mobile sheet/drawer | Custom | Không | `absolute inset-0` trong fixed wrapper | Có giới hạn chiều rộng | Hook focus tự viết, restore focus trùng lặp | Không | Không Portal; duplicate với Admin; scroll lock phụ thuộc implementation tự viết |
| Điều hướng Admin | Toàn bộ `/admin/*` | `AdminShell` mobile navigation | Mobile sheet/drawer | Custom | Không | `absolute inset-0` trong fixed wrapper | Có giới hạn chiều rộng | Hook focus tự viết | Không | Không Portal; z-index khác Workspace; duplicate implementation |
| Quản lý người dùng | `/admin/users` | `AdminUsersPage` | Lock / unlock / archive | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng thay vì hành động an toàn | Có | Thiếu description liên kết ARIA; footer không chuẩn hóa; pending text generic |
| Chi tiết người dùng | `/admin/users/[id]` | `AdminUserDetailPage` | Lock / unlock / archive | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Close/Escape chưa bị chặn nhất quán khi pending; thiếu description liên kết ARIA |
| Danh sách mẫu drone | `/admin/drone-models` | `AdminDroneModelsPage` | Tạo bản nháp | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Form dài cuộn cả content; header/footer không cố định; description chỉ là text thường |
| Chi tiết mẫu drone | `/admin/drone-models/[id]` | `AdminDroneModelDetailPage` | Publish / archive / create version | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Alert và form dùng cùng semantics; destructive action chưa có policy focus an toàn |
| Danh sách khu vực hạn chế | `/admin/restricted-zones` | `AdminRestrictedZonesPage` | Tạo bản nháp | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Description không liên kết ARIA; form dài không có body scroll chuẩn |
| Nhập khu vực hạn chế | `/admin/restricted-zones` | `RestrictedZoneImportDialog` | Import/upload | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Bảng preview có scroll cục bộ | Focus nút đóng | Preview + commit | Pending commit có guard riêng nhưng dismiss policy không nằm ở foundation |
| Chi tiết khu vực hạn chế | `/admin/restricted-zones/[id]` | `AdminRestrictedZoneDetailPage` | Publish / archive / create version | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Semantics và intent chưa phân biệt; pending text generic |
| Danh sách quy tắc an toàn | `/admin/safety-rules` | `AdminSafetyRulesPage` | Tạo bản nháp | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Description không liên kết ARIA; body/footer không chuẩn hóa |
| Chi tiết quy tắc an toàn | `/admin/safety-rules/[id]` | `AdminSafetyRuleDetailPage` | Publish / archive / create version | `AdminDialog` custom dùng chung | Không | `absolute inset-0` | Chiều rộng responsive cơ bản | Focus nút đóng | Có | Alert và form dùng cùng semantics; hash dài có nguy cơ ảnh hưởng layout |
| Danh sách kế hoạch bay | `/flight-plans` | `ArchiveDialog` | Archive | Custom | Không | `fixed inset-0` gộp overlay/content | Có | Tự focus destructive action | Có | Không focus trap/restore; không click-outside policy; không Portal; error hiển thị ngoài dialog |
| Trình lập kế hoạch bay | `/flight-plans/new`, `/flight-plans/[id]` | `FlightPlanWizard` | Unsaved reload / leave | Native `window.confirm` | Trình duyệt | Trình duyệt | Phụ thuộc trình duyệt | Phụ thuộc trình duyệt | Không | Text và accessibility không theo UI system; không kiểm soát focus/pending |
| Chi tiết nhật ký chuyến bay | `/flight-logs/[id]` | `MarkInvalidDialog` | Mark invalid | Custom | Không | `fixed inset-0` gộp overlay/content | Có | Tự focus destructive action | Có | Không focus trap/restore; thiếu description id; error hiển thị ngoài dialog |
| Quản lý drone và pin | `/drones` | Inline archive confirmation | Archive drone / battery | Custom inline | Không | Không có | Theo page | Không focus/trap/restore | Có | `role=alertdialog` nhưng không modal; nằm trong document flow; primary action đứng trước Hủy |
| Nền tảng Admin | Các route Admin nêu trên | `AdminDialog` | Form/detail/admin action foundation | Custom shared | Không | `absolute inset-0` | `min()` + `90vh` | Hook tự viết | Tùy consumer | ID title cố định; không description; không scroll lock main; không variants; close behavior phân tán |

## Tổng hợp

- 16 surface/call site được audit, tương ứng 27 biến thể flow.
- 9 call site dùng `AdminDialog` custom; không có shared `Dialog`, `AlertDialog` hoặc `Sheet` theo shadcn/Radix.
- 3 alert dialog custom ngoài `AdminDialog`: lưu trữ kế hoạch bay, đánh dấu nhật ký không hợp lệ, lưu trữ drone/pin.
- 2 flow dùng `window.confirm`: tải phiên bản mới nhất và rời trình lập kế hoạch khi có thay đổi chưa lưu.
- 2 mobile drawer custom: Workspace và Admin.
- Không phát hiện custom `createPortal`, direct Radix Dialog import, positive `tabIndex`, hoặc z-index cực lớn trong frontend.

## Phân loại nghiệp vụ không có dialog hiện tại

- Auth/session: đăng xuất hiện thực thi trực tiếp; session hết hạn chuyển về đăng nhập qua auth flow, không có dialog.
- Clone Flight Plan và xác nhận Flight Log hiện thực thi trực tiếp; không thêm confirm vì yêu cầu không thay đổi nghiệp vụ.
- Retry analysis/provider/job hiện là button action trực tiếp; không thêm dialog nếu luồng hiện tại không yêu cầu xác nhận.
- Operations/audit không có replay/DLQ mutation trong frontend hiện tại.

