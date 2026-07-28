# SkyRoute UI Motion Audit

## Kết quả audit

Inventory chi tiết nằm tại `docs/ui-motion-inventory.md`. Audit ban đầu quét 124 source files trong các vùng UI được yêu cầu và ghi nhận:

- 33 khai báo `transition` cục bộ, không có duration/easing chung;
- 34 `animate-*` cho spinner/skeleton;
- 0 `transition-all` và 0 custom keyframe;
- 5 `requestAnimationFrame`, đều phục vụ focus/resize chứ không phải animation loop;
- 5 camera `easeTo` MapLibre với duration hard-code và 3 `fitBounds`;
- dialog/drawer/tab/wizard/error/status có nhiều điểm mount hoặc đổi state tức thì;
- Flight Plans và Flight Logs đã dùng `placeholderData`, Dashboard đã giữ query data khi refetch.

## Thay đổi

- Tạo tokens 80/140/200/280ms và easing tập trung bằng CSS/TypeScript.
- Thay bare transition ở các primitive/key feature bằng explicit motion utilities; vẫn không có `transition-all`.
- Thêm reduced-motion toàn cục cho shared entry motion, spinner, skeleton, pressed transform và MapLibre camera.
- Thêm page boundary entry nhẹ, landing hero entry, navigation active feedback và mobile drawer backdrop/panel motion.
- Chuẩn hóa button/input/form feedback, Admin dialog, custom confirmation, status badge, empty/error state và skeleton entry.
- Wizard chỉ animate wrapper step; không thay handler, reset, submit contract hoặc key của map.
- Route Editor thêm tab/selected waypoint feedback mà không animate grid layout hoặc reorder height.
- MapLibre dùng token duration cho focus do user yêu cầu; initial fit và restricted-zone fit vẫn tức thì, map instance không bị recreate.
- Dashboard, Flight Plans và Flight Logs giữ data khi background fetching; chỉ giảm opacity nhẹ và giữ status text.

## Static policy

`pnpm verify:ui-motion` kiểm tra:

- không có `transition-all`, common duration trên 400ms hoặc positive delay lớn;
- không có `setInterval` cho UI motion;
- pulse/spin và `requestAnimationFrame` phải nằm trong allowlist có lý do;
- tokens, reduced-motion và các component trọng yếu vẫn dùng shared motion;
- không thêm animation framework;
- focused tests, production build, bundle scan và HTTP smoke các route chính;
- cleanup production process/build tạm trong `finally`.

## Deferred có chủ đích

- Không thêm exit presence abstraction chỉ để chờ dialog/sheet animation; close/focus/accessibility vẫn tức thì.
- Không animate height cho inline error, accordion hoặc item removal vì có nguy cơ layout shift.
- Không animate toàn bộ table/grid, card không clickable, critical status hoặc polling update.
- Không thêm scroll reveal/observer, parallax hoặc page transition global có thể ảnh hưởng scroll/back-forward.
- Browser visual QA không được thay bằng Playwright dependency; nếu browser binding không khả dụng, dùng focused tests, production HTTP smoke và checklist thủ công dưới đây.

## Manual QA checklist

- Desktop/mobile: mở và đóng workspace/admin drawer bằng click và Escape; kiểm tra focus restore.
- Reduced motion của hệ điều hành: drawer/dialog/wizard không slide/scale, spinner/skeleton tĩnh nhưng text còn rõ.
- Login/register: focus, error và pending không đổi kích thước button hoặc trì hoãn submit.
- Dashboard/list: refetch/filter/pagination vẫn giữ data cũ đến khi response mới tới.
- Flight Planner: bước 2 sang 3 không tạo plan; quay lại giữ pin; chỉ nút lưu cuối submit.
- Route Editor: đổi tab không recreate map; chọn/reorder waypoint không reset camera.
- Map: initial fit một lần; chọn marker focus ngắn; reduced motion camera chuyển tức thì.
- Admin/Flight Logs: dialog focus ngay, Escape/cancel chạy ngay và pending mutation không đóng sớm.
- Keyboard/touch: focus ring, tab order, target size và screen-reader text không phụ thuộc animation.

## Validation đã chạy

- Focused motion regression: 10 test files, 47 tests pass.
- Full test và `test:ci`: mỗi lượt 144 test files, 606 tests pass (API 426, web 180).
- Production build: 18 static pages generated, các dynamic detail/report routes compile thành công.
- `verify:ui-motion`: chạy ba lượt (bao gồm một lượt cuối sau rà soát pressed state); mỗi lượt static audit 127 source files, focused tests, build, 45 JavaScript chunks (3,151,271 bytes) và HTTP smoke 7 routes đều pass; process/build tạm được cleanup.
- Client bundle security scan: 448 files pass; không có animation framework mới và MapLibre vẫn qua lazy boundary hiện có.
- Migration show/check: toàn bộ 30 migration đã applied, không có migration pending; task không tạo migration.
- Formatter, format check, lint, TypeScript strict và `git diff --check` đều pass.

Không có build artifact trước thay đổi để so sánh byte-for-byte. Bundle hiện tại được ghi làm baseline mới; dependency list không đổi và phần motion mới chỉ thêm CSS cùng helper TypeScript nhỏ. Browser runtime không cung cấp browser binding trong phiên này, nên chưa đánh giá cảm nhận chuyển động bằng browser thật; production HTTP smoke, component behavior tests, static audit và checklist thủ công được dùng thay thế.
