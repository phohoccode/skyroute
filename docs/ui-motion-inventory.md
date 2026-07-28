# SkyRoute UI Motion Inventory

## Phạm vi audit

- Đã quét 124 file trong `apps/web/src/app`, `apps/web/src/components`, `apps/web/src/features` và `apps/web/src/lib`.
- Không có `apps/web/src/styles` hoặc `tailwind.config.*`; hệ thống style hiện dùng Tailwind CSS 4 và `apps/web/src/app/globals.css`.
- Baseline trước thay đổi: 33 khai báo `transition`, 34 khai báo `animate-*`, 0 `transition-all`, 0 keyframe tự viết, 5 `requestAnimationFrame`, 5 camera transition MapLibre và 3 `fitBounds`.
- `requestAnimationFrame` hiện có phục vụ focus sau khi đóng drawer, focus validation và `map.resize()`, không phải vòng lặp animation.
- `setTimeout` trong search debounce và analysis polling là logic dữ liệu, không phải animation.

## Inventory

| Feature | Component | Trạng thái hiện tại | Vấn đề | Motion đề xuất | Mức ưu tiên | Reduced motion |
| ------- | --------- | ------------------- | ------ | -------------- | ----------- | -------------- |
| Page transition | `ViewportShell` | Nội dung route xuất hiện ngay | Chuyển route trong workspace/admin hơi đột ngột | Fade và dịch dọc 4px tại page boundary, chỉ khi component mount | P1 | Bỏ transform và animation |
| Navigation | `AppShell`, `AdminShell` | Active/hover dùng `transition` không chỉ rõ thuộc tính | Duration/easing phụ thuộc mặc định; có thể animate thuộc tính ngoài ý muốn | Transition màu nhanh bằng token | P0 | Tắt transition |
| Sheet | Mobile navigation của workspace/admin | Backdrop và panel mount/unmount tức thì | Drawer xuất hiện cứng dù focus/Escape đã đúng | Backdrop fade, panel slide 12px khi mở; callback/focus chạy ngay | P0 | Không slide, không animation |
| Buttons | Các button class cục bộ | Một số dùng `transition`, một số không có feedback | Không nhất quán, pending/disabled đổi cứng | Shared interaction utility cho color, shadow và pressed transform nhỏ | P0 | Tắt transform/transition |
| Forms | Auth, drone, plan, log, admin inputs | Focus ring tức thì; lỗi form mount ngay | Feedback không nhất quán | Transition color/ring nhanh; lỗi fade ngắn, không trì hoãn validation | P0 | Tắt animation |
| Dialog | `AdminDialog` | Backdrop/panel mount tức thì | Confirmation và form dialog mở cứng | Backdrop fade, panel fade + scale 0.98; focus trap hoạt động ngay | P0 | Không scale, không animation |
| Dialog | Archive plan và invalid flight log dialogs | Custom dialog mount tức thì | Không dùng motion pattern chung | Áp dụng class backdrop/panel chung, giữ mutation pending | P1 | Không scale, không animation |
| Tabs | `RouteEditor` planner tabs | Content đổi ngay | Map/waypoint/analysis tab đổi đột ngột | Active control transition màu; content fade nhỏ không đổi layout | P0 | Tắt animation |
| Wizard | `FlightPlanWizard` | Step content thay ngay, stepper ổn định | Bước mới xuất hiện cứng | Animate wrapper của nội dung step, không key/remount MapLibre | P0 | Tắt transform/animation |
| Wizard | Final submit và validation | Callback chạy trực tiếp | Có regression lịch sử về auto-submit/reset selection | Chỉ thêm presentation; giữ `type="button"` cho Continue/Back và explicit submit cuối | P0 | Không ảnh hưởng hành vi |
| Lists/Tables | Flight Plans | Giữ data khi `isFetching`, có text cập nhật | Indicator và row state đổi cứng | Giữ content, transition opacity rất nhẹ và status indicator | P0 | Không đổi opacity |
| Lists/Tables | Dashboard | Giữ data khi refetch | Nút và alert cập nhật cứng | Spinner reduced-motion, content retained, alert/status enter nhẹ | P1 | Static icon/text |
| Lists/Tables | Drones, Flight Logs, Admin lists | Initial skeleton và mutation states riêng lẻ | Transition/pending không đồng nhất | Shared control/state utilities; không thay data bằng skeleton khi background fetch | P1 | Static loading state |
| Pagination | Flight Plans, Flight Logs, Admin | Disable trong fetch; content cập nhật ngay | Điều khiển đúng vị trí nhưng thiếu feedback nhất quán | Transition màu/opacity bằng token; không slide table | P1 | Tắt transition |
| Loading/Skeleton | `loading-skeletons` | Pulse có `motion-reduce:animate-none` | Tốt nhưng skeleton chuyên biệt/map chưa đồng nhất | Chuẩn hóa class skeleton và fade content khi initial load kết thúc | P0 | Placeholder tĩnh |
| Loading/Skeleton | Map, battery, weather, terrain | Pulse thiếu reduced-motion ở nhiều nơi | Chuyển động vẫn chạy khi user yêu cầu giảm motion | Thêm `motion-reduce:animate-none`, giữ kích thước cố định | P0 | Placeholder tĩnh |
| Loading | Spinners toàn ứng dụng | `animate-spin` không có reduced-motion | Spinner vẫn quay trong reduced motion | Tắt spin nhưng giữ icon và text trạng thái | P0 | Icon tĩnh + text |
| Empty/Error | Shared/admin và feature error states | Mount tức thì | Feedback đột ngột, action styling không nhất quán | Fade ngắn cho state, CTA dùng interaction utility | P1 | Không animation |
| Success/Alert | Wizard save, form alerts, dashboard alerts | Nội dung/icon đổi ngay | Thay đổi trạng thái khó nhận biết, nhưng không được pulse critical | Fade/transition màu một lần; giữ text và `aria-live` | P1 | Tức thì, đủ text |
| Status | Admin/status badges và report statuses | Màu/text đổi tức thì | Thiếu nhất quán | Transition màu/viền nhanh, không pulse READY/FAILED/BLOCKED | P1 | Tắt transition |
| Cards | Landing feature cards | Card tĩnh và không clickable | Không nên giả affordance | Không thêm hover nâng card | P2 | Không cần |
| Cards | Dashboard quick actions | Clickable nhưng hover đổi cứng | Thiếu pressed/focus feedback | Color/shadow và translate tối đa -1px; pressed scale nhỏ | P1 | Không transform |
| Landing | Hero/content | Nội dung xuất hiện tức thì | First paint hơi cứng | Một page-entry nhẹ cho hero copy/actions; không stagger/observer | P1 | Hiện ngay |
| Landing | Header/footer links và CTA | Hover không đồng nhất | Link/CTA thiếu feedback chung | Transition màu/underline và pressed state theo token | P1 | Tắt transition |
| Map | `RouteMap` initial route | `fitBounds` duration 0, chỉ chạy lần đầu | Đúng về ổn định; không cần thêm hiệu ứng dài | Giữ initial fit một lần và không recreate map | P0 | Giữ duration 0 |
| Map | `RouteMap` selected waypoint/weather/terrain/battery | `easeTo` hard-code 250ms | Không dùng token và không tôn trọng reduced motion | Dùng duration slow 280ms hoặc 0 khi reduced motion | P0 | Camera duration 0 |
| Map | Restricted zone focus | `fitBounds` duration 0 | Hơi cứng nhưng tránh camera dài/background animation | Giữ tức thì; chỉ user-directed focus mới được animate ngắn | P1 | Duration 0 |
| Map | Marker selection | Ring/scale đổi tức thì | Selected marker thiếu feedback | Transition transform/shadow ngắn trên marker | P1 | Tắt transition |
| Waypoints | `RouteEditor` list/card selection | Background/outline đổi ngay | Selection và insert chưa rõ | Transition màu/shadow; item mới fade ngắn, không animate height/reorder | P1 | Không movement |
| Reports | Analysis/report sections | Render tức thì, loading riêng lẻ | Skeleton/spinner reduced-motion chưa đồng nhất | Shared state entry và loading classes, không pulse critical status | P1 | Static state |
| Flight Logs | List/detail/upload dialogs | Pending và dialog đổi tức thì | Feedback không đồng nhất | Shared control/dialog/state motion | P1 | Static text/icon |
| Admin | CRUD pages/provider status | Dialog/status/loading không đồng nhất | Polling/mutation có thể tạo flash cục bộ | Giữ rows, transition trạng thái nhẹ, shared dialog/control classes | P0 | Tắt movement |

## Quyết định audit

- Không thêm animation package; CSS hiện có đủ cho các transition ngắn và không làm tăng bundle JavaScript.
- Không tạo global route transition có exit delay vì có thể phá back/forward, scroll và React Query cache.
- Không animation các card không clickable, critical status hoặc toàn bộ table/grid.
- Không dùng JavaScript timer/frame loop cho motion. Các frame callback phục vụ focus/resize được giữ và phải có allowlist giải thích trong static verifier.
- Exit animation cho component conditional-mount không được ưu tiên hơn focus/accessibility; close action và unmount vẫn xảy ra ngay.
