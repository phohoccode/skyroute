# SkyRoute UI Motion System

## Nguyên tắc

Motion của SkyRoute phải làm rõ phản hồi và quan hệ nguyên nhân - kết quả. Chuyển động không được trì hoãn callback, focus, validation, route navigation hoặc dữ liệu nghiệp vụ; không được là tín hiệu duy nhất cho trạng thái.

Ưu tiên `opacity`, `transform`, màu, border và shadow nhỏ. Không animate layout (`width`, `height`, `top`, `left`, margin, padding hoặc grid tracks) nếu chưa có bằng chứng cần thiết. Không dùng bounce, elastic, parallax, stagger dài, confetti hoặc pulse vô hạn cho trạng thái critical.

## Tokens

CSS variables nằm trong `apps/web/src/app/globals.css`; giá trị TypeScript tương ứng nằm trong `apps/web/src/lib/motion.ts` cho API cần số như MapLibre.

| Token | Giá trị | Dùng cho |
| ----- | ------- | -------- |
| `instant` | 80ms | Status, pressed, icon/color nhỏ |
| `fast` | 140ms | Hover, focus, button, backdrop |
| `normal` | 200ms | Dialog, tab, wizard, alert |
| `slow` | 280ms | Page entry, sheet, camera do user yêu cầu |

Easing chuẩn:

- `standard`: `cubic-bezier(0.2, 0, 0, 1)` cho hover/move.
- `enter`: `cubic-bezier(0, 0, 0, 1)` cho nội dung xuất hiện.
- `exit`: `cubic-bezier(0.4, 0, 1, 1)` cho exit ngắn khi component có presence support.
- `emphasized`: `cubic-bezier(0.2, 0, 0, 1)` cho movement có chủ đích.

Không dùng common interaction trên 400ms và không tự chọn duration mới trong component.

## Shared utilities

- `motion-control`: màu, border, shadow và opacity cho input/tab/navigation.
- `motion-action`: như control, thêm pressed transform `scale(0.99)` và hover translate tối đa `-1px` trên thiết bị có hover.
- `motion-page-enter`: fade + translateY 6px ở page/shell boundary.
- `motion-step-enter`: nội dung wizard/tab mới.
- `motion-state-enter`: loading, empty, error hoặc panel state.
- `motion-feedback-enter`: form error/success/inline feedback.
- `motion-backdrop-enter`: backdrop fade.
- `motion-dialog-enter`: dialog fade + scale `0.98` quanh tâm.
- `motion-sheet-enter`: mobile drawer fade + translateX 12px.
- `motion-status`: màu/border/icon/status transition nhanh.
- `motion-data-region`: giữ nội dung và giảm opacity nhẹ trong background fetch.

Chỉ thêm utility khi component thật sự có state transition. Card không clickable không dùng hover elevation.

## Reduced motion

`@media (prefers-reduced-motion: reduce)`:

- tắt animation của shared entry utilities;
- tắt pulse/spin nhưng vẫn giữ placeholder, icon và status text;
- bỏ hover/pressed transform;
- rút transition về tức thì và tắt smooth scrolling;
- `mapMotionDuration()` trả `0` để camera MapLibre không di chuyển.

Không dùng JavaScript hook nếu CSS đủ. Chỉ đọc media query trong helper MapLibre vì camera API cần duration dạng số.

## Component patterns

### Navigation, buttons và forms

Active/hover/focus chỉ transition màu, border và shadow. Button action chạy ngay; disabled không có transform. Pending giữ min-height/min-width hiện có, spinner luôn đi cùng text. Error mount ngay và chỉ fade hỗ trợ nhận biết.

### Dialog và sheet

Focus trap, initial focus, Escape và restore focus chạy ngay, không đợi animation. Conditional dialog được phép unmount ngay khi đóng để accessibility ưu tiên hơn exit effect. Mutation pending không tự đóng trước kết quả.

### Lists và server state

Initial load dùng skeleton cùng hình dạng. Background fetch giữ data hiện tại bằng React Query `placeholderData` hoặc cache hiện có; `motion-data-region` không thay table/card bằng skeleton. Không animate hàng loạt row hoặc toàn bảng.

### Wizard và MapLibre

Chỉ wrapper nội dung step được animate. Stepper và form state không remount; Continue/Back phải là `type="button"`, submit cuối là explicit action. Không key/remount MapLibre để tạo hiệu ứng.

Initial route `fitBounds` chạy một lần với duration 0. Camera chỉ `easeTo` ngắn khi user chọn waypoint/weather/terrain/battery. Reduced motion dùng duration 0. Reorder/input update không reset zoom hoặc animate camera.

## Accessibility và performance

- DOM order và `aria-live` không đổi vì motion.
- Skeleton là `aria-hidden` bên trong một status region và không focusable.
- Hover luôn có focus/touch equivalent.
- Không dùng timer/interval/frame loop cho animation.
- `requestAnimationFrame` chỉ được dùng có allowlist cho focus sau render hoặc `map.resize()` một lần.
- Không giữ `will-change` vĩnh viễn và không cài animation package cho các pattern CSS hiện tại.

## Thêm motion mới

1. Xác định state change cần phản hồi; nếu không có nguyên nhân - kết quả rõ, không thêm motion.
2. Dùng utility/token hiện có và chỉ animate compositor-friendly properties.
3. Kiểm tra reduced motion, focus, screen reader text và touch target.
4. Thêm test hành vi, không assert theo từng millisecond.
5. Chạy `pnpm verify:ui-motion` và chỉ thêm allowlist với scope hẹp cùng lý do cụ thể.
