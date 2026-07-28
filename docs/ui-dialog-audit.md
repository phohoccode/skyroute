# Báo cáo audit hộp thoại giao diện

## Phạm vi

Inventory chi tiết nằm tại `docs/ui-dialog-inventory.md`. Audit bao phủ `apps/web/src/app`, `components`, `features`, `lib` và `apps/web/test`.

- 16 surface/call site ban đầu, tương ứng 27 biến thể flow.
- 9 call site dùng `AdminDialog` custom.
- 3 alert dialog custom, 2 browser confirm và 2 mobile drawer custom.
- Không có custom `createPortal` hoặc direct Radix Dialog trước thay đổi.

## Foundation đã chuẩn hóa

- Thêm shared `Dialog`, `AlertDialog`/`ConfirmationDialog` và `Sheet` dựa trên Radix primitives theo convention shadcn.
- Tất cả modal/drawer mount vào `document.body` bằng Portal.
- Overlay dùng `fixed inset-0 z-40`; content dùng `fixed`, căn giữa viewport và `z-50`.
- Dialog dùng `100dvh`, margin viewport 1rem, body scroll riêng, header/footer `shrink-0`.
- Radix quản lý body scroll lock, focus trap, Escape, outside interaction và restore focus.
- Confirmation đặt Hủy trước destructive action; pending chặn dismiss và duplicate submit.
- Animation open 200ms, close 140ms; reduced-motion tắt animation.
- Top loader giữ `zIndex: 30`, thấp hơn overlay; skip link dùng `z-40` thay vì arbitrary `z-[60]`.

## Component đã migrate

- Workspace mobile navigation và Admin mobile navigation chuyển sang shared Sheet; xóa focus/Escape implementation trùng.
- Admin user lock/unlock/archive chuyển sang ConfirmationDialog.
- Drone Model publish/archive/create version chuyển sang ConfirmationDialog.
- Restricted Zone publish/archive/create version chuyển sang ConfirmationDialog.
- Safety Rule publish/archive/create version chuyển sang ConfirmationDialog.
- Admin create/import forms tiếp tục qua `AdminDialog`, nhưng wrapper này giờ dùng shared Dialog Portal.
- Flight Plan archive, Flight Log mark-invalid và Drone/Battery archive chuyển sang ConfirmationDialog.
- Hai `window.confirm` trong Flight Plan Wizard chuyển sang unsaved-changes ConfirmationDialog.

## Ngoại lệ giữ lại

Không giữ custom modal. Static allowlist chỉ có hai nhóm overlay không phải dialog:

- Landing media contrast overlay trong `app/page.tsx`.
- Map canvas/loading layers trong `route-map.tsx`.

Hai ngoại lệ không interactive, không có dialog semantics và chỉ bị giới hạn trong media/map region.

## Feature coverage

- Auth/session: không thêm confirm cho logout hoặc session expiry vì flow hiện tại không có yêu cầu nghiệp vụ xác nhận.
- Drones/Batteries: archive drone/pin dùng shared destructive confirmation.
- Flight Plans: archive, bỏ thay đổi khi reload và bỏ thay đổi khi rời planner dùng shared confirmation.
- Flight Logs: mark-invalid dùng shared destructive confirmation; confirm-quality giữ direct action theo nghiệp vụ hiện tại.
- Admin Users: lock, unlock và archive dùng shared confirmation.
- Drone Models, Restricted Zones và Safety Rules: create form dùng Dialog; lifecycle actions dùng ConfirmationDialog.
- Audit/Operations: frontend hiện không có replay/DLQ mutation cần dialog; không thêm nghiệp vụ mới.

## Guard kiến trúc

`pnpm verify:ui-dialogs:static` chặn:

- direct Radix Dialog import ngoài shared UI;
- browser-native modal;
- custom dialog role/aria-modal;
- full-screen overlay ngoài shared UI;
- `absolute inset-0` ngoài allowlist có lý do;
- positive tab index, extreme z-index và `transition-all`.

## Kiểm chứng

Shared tests kiểm tra Portal, overlay fixed/inset, viewport centering, z-index, title/description, initial safe focus, focus wrap, Escape, restore focus, scroll lock, pending dismiss policy, mobile footer và logical action order.

Representative tests bao phủ Flight Plan archive/unsaved flow, Drone archive, User lock/error, Restricted Zone archive, Safety Rule publish, Flight Log mark-invalid foundation và shell mobile drawer.

Kết quả command, production smoke và giới hạn browser QA được ghi trong báo cáo hoàn thành của thay đổi này.

In-app browser không khả dụng trong môi trường kiểm tra hiện tại, vì vậy chưa thể xác nhận trực quan ở các viewport thật. Kiểm chứng thay thế gồm component tests trong JSDOM, production build và HTTP smoke trên các route đại diện; giới hạn này không được coi là browser QA.
