# UI Visual Consistency Audit

## 1. Mục tiêu

Chuẩn hóa frontend SkyRoute theo ngôn ngữ thị giác gọn, kỹ thuật và đáng tin cậy. Bề mặt sản phẩm ưu tiên đường biên, khoảng cách, typography và trạng thái rõ ràng; không dùng bo góc hoặc đổ bóng để trang trí.

Phạm vi audit bao gồm toàn bộ public/auth routes, workspace, flight planning, account và admin. Audit không thay đổi API, nghiệp vụ, quyền truy cập, responsive behavior hoặc kiến trúc dữ liệu.

## 2. Nguyên tắc nền

- Bán kính mặc định bằng `0`; component tương tác và container dùng hình chữ nhật.
- Màu phải đến từ semantic tokens hiện có, không thêm raw hex hoặc arbitrary color.
- Elevation chỉ dùng khi cần biểu đạt lớp phủ hoặc bề mặt nổi trên map.
- Trạng thái không chỉ dựa vào màu; giữ text, icon và ARIA semantics hiện có.
- Target tương tác chính tối thiểu 44px; biến thể compact chỉ dùng trong toolbar hoặc bảng dày thông tin.
- Focus ring, disabled, pending, invalid và read-only phải nhất quán.
- Motion tuân theo `docs/ui-motion-system.md` và `prefers-reduced-motion`.

## 3. Baseline trước chuẩn hóa

Audit ban đầu trên `apps/web/src` ghi nhận:

- 99 file TSX.
- 115 lần dùng `rounded-md`, 4 `rounded-sm`, 1 `rounded-lg`, 2 `rounded-full` và 3 `rounded-none`.
- Token gốc `--radius` là `0.5rem`, làm bo góc xuất hiện trên hầu hết màn hình.
- Button và form control lặp class theo từng feature; chưa có primitive dùng chung cho button, input, select, textarea và card.
- Một số elevation chỉ mang tính trang trí: dashboard quick action, selected drone và selected route summary.
- MapLibre controls vẫn dùng border radius mặc định của thư viện.
- Dialog, sheet, map inspector và map-local notice có elevation phục vụ đúng quan hệ lớp.

## 4. Quyết định radius

Các token `--radius`, `--radius-sm`, `--radius-md`, `--radius-lg` và `--radius-xl` đều bằng `0rem`. Vì vậy các utility radius token cũ cũng render vuông trong lúc feature dần chuyển sang primitive rõ nghĩa.

Primitive mới và shared overlays dùng `rounded-none` trực tiếp. Verifier cấm radius lớn, radius arbitrary và `rounded-full` ngoài allowlist semantic.

## 5. Ngoại lệ hình tròn

Chỉ giữ hai trường hợp hiện có:

| File | Phần tử | Lý do |
| --- | --- | --- |
| `route-calculation-panel.tsx` | Nút mốc trên timeline | Biểu diễn vị trí điểm trên tuyến, không phải container trang trí |
| `route-map.tsx` | Chấm vị trí người dùng | Map position marker có ngữ nghĩa hình tròn |

Avatar, radio, switch, spinner và circular progress tiếp tục là ngoại lệ hợp lệ khi xuất hiện. Ngoại lệ mới phải được giải thích và thêm có chủ đích vào verifier.

## 6. Quyết định elevation

Elevation bị loại khỏi card/action/selection thông thường. Allowlist hiện tại chỉ gồm:

- `Dialog` và `AlertDialog`: lớp modal trên overlay.
- `Sheet`: mobile navigation trên nội dung.
- Route inspector và edge trigger: bề mặt nổi trên map canvas.
- Restricted-zone map notice: thông báo cục bộ nổi trên map.
- Top loader: cấu hình package tắt shadow, không tạo elevation thực tế.

Không cho phép arbitrary shadow hoặc hover-only shadow.

## 7. Shared primitives

| Primitive | Contract chính |
| --- | --- |
| `Button` / `buttonStyles` | Variants primary, secondary, outline, ghost, destructive; sizes 40/44/48px; pending và disabled semantics |
| `Input`, `Select`, `Textarea` / `fieldControlStyles` | Border, focus ring, invalid, disabled, read-only và compact size thống nhất |
| `Card` / `cardStyles` | Border-led surface, radius 0, không elevation mặc định |
| `Dialog`, `AlertDialog`, `Sheet` | Radius 0, overlay/focus/close semantics giữ nguyên |
| `StatusBadge` | Radius 0, semantic color, icon/text và wrapping giữ nguyên |

Feature có thể dùng style helper khi chưa thể đổi element sang component mà không ảnh hưởng React Hook Form, Radix `asChild` hoặc API hiện tại.

## 8. Button audit

- Primary, secondary/outline, destructive và ghost được chuẩn hóa qua `buttonStyles`.
- Default target là 44px; large là 48px; compact là 40px; icon-only là 44x44px.
- Pending state dùng spinner, `aria-busy`, disabled state và label thay thế.
- Auth submit dùng `Button`; landing, error states, admin, drones, flight logs và flight plans dùng shared helper.
- Các toolbar action 36-40px được giữ khi mật độ thông tin yêu cầu, nhưng không áp dụng cho icon-only action chính.

## 9. Form controls audit

- Input, select và textarea dùng cùng border, background, focus ring, invalid ring và disabled opacity.
- Auth inputs, admin forms, drone forms, flight-log forms và flight-plan forms dùng `fieldControlStyles` trực tiếp hoặc thông qua primitive.
- Password visibility control giữ target 44px và accessible label.
- Validation text, label association và React Hook Form/Zod behavior không thay đổi.

## 10. Card và panel audit

- Card/auth panel dùng border và background token; bỏ radius lớn và shadow trang trí.
- Dashboard, drone, log, plan, report và admin panels nhận radius 0 qua token.
- Không thêm card lồng card; các section hiện hữu giữ hierarchy và spacing.
- Empty/error/status panels dùng border style để phân biệt thay vì elevation.

## 11. Dialog, sheet và modal audit

- Shared dialog, alert dialog và sheet là nguồn style duy nhất cho lớp phủ.
- Content và close action dùng radius 0.
- Header/body/footer, focus trap, Escape, overlay click và loading lock giữ behavior hiện tại.
- Elevation modal được giữ vì biểu đạt đúng lớp, không phải trang trí.

## 12. Status badge audit

- `StatusBadge` dùng radius 0 và tiếp tục lấy tone/label/icon từ registry typed hiện có.
- Không đổi status mapping hoặc backend enum.
- Badge vẫn wrap trên viewport hẹp và không dùng màu làm tín hiệu duy nhất.

## 13. Navigation, tabs và stepper audit

- Workspace shell, admin shell, sidebar, mobile sheet, active navigation, breadcrumbs và route protection không đổi behavior.
- Token radius 0 áp dụng cho nav item và mobile trigger.
- Drone tabs và flight-plan stepper giữ keyboard/selection semantics; selection dựa vào text, border và state chứ không chỉ màu.

## 14. Table và data-list audit

- Dashboard, flight plans, logs và admin lists giữ cấu trúc table/header/pagination hiện tại.
- Container bo góc cũ render vuông qua token; không thêm shadow.
- Search, filters, pagination và row actions dùng form/button language thống nhất.
- Responsive overflow và mobile card/list fallback không thay đổi.

## 15. Map controls audit

- MapLibre control group được override về radius 0 và không dùng box shadow mặc định.
- Map control button có kích thước 44x44px.
- Geolocation dot giữ hình tròn semantic và chuyển từ arbitrary shadow sang semantic ring token.
- Route inspector và restricted-zone notice giữ elevation allowlisted; editor geometry, marker interaction và dynamic loading không đổi.

## 16. Feedback states audit

- Loading skeleton không phụ thuộc bo góc và vẫn tôn trọng reduced motion.
- Error/success/warning/empty states giữ icon, heading, mô tả và next action.
- Auth form error và global/page error actions dùng primitives chung.
- Không ẩn raw state cần thiết cho assistive technology và không thay đổi error mapping.

## 17. Route inventory

| Nhóm | Routes/components đã audit | Baseline chính | Kết quả | Ưu tiên |
| --- | --- | --- | --- | --- |
| Public | `/`, global error, 404 | CTA và auth-like panels dùng radius/shadow rời rạc | Shared button/card tokens, square skeleton/action | P1 hoàn tất |
| Auth | `/login`, `/register` | Card `rounded-lg shadow-sm`, controls lặp class | Square card, shared controls/button, giữ auth state | P0 hoàn tất |
| Workspace shell | `/dashboard`, `/drones`, `/flight-plans/*`, `/flight-logs/*`, `/settings/security` | Nav/action dùng radius token | Zero-radius token áp dụng toàn shell, behavior giữ nguyên | P0 hoàn tất |
| Dashboard | `/dashboard` | Quick action hover shadow | Bỏ decorative shadow; panel/table vuông qua token | P1 hoàn tất |
| Drones | `/drones` | Local classes và selected-card shadow | Shared helpers, bỏ selection shadow | P1 hoàn tất |
| Flight plans | list/new/detail/report | Local controls, wizard/analysis panels, map controls | Shared helpers, square controls/panels, semantic map marker | P0 hoàn tất |
| Flight logs | list/detail | Local controls và action classes | Shared form/button helpers | P1 hoàn tất |
| Account | `/settings/security` | Auth form language | Nhận shared auth controls và zero-radius tokens | P1 hoàn tất |
| Admin shell | `/admin/*` | Local admin class constants | Admin UI delegates shared helpers; shell nhận tokens | P0 hoàn tất |
| Admin users/models | list/detail | Tables, forms, dialogs | Shared admin controls/dialog/status system | P1 hoàn tất |
| Restricted zones | list/detail/editor | Map controls và floating notice | Square MapLibre controls; notice elevation allowlisted | P0 hoàn tất |
| Safety rules | list/detail/editor | Dense forms, status and dialogs | Shared admin/status/dialog system | P1 hoàn tất |
| Audit/operations | list/detail/dashboard | Dense tables and filters | Shared admin controls and zero-radius containers | P1 hoàn tất |

## 18. Responsive và accessibility

- Không đổi breakpoints, shell scrolling, drawer mobile hoặc map responsive layout.
- Shared controls giữ focus-visible ring và disabled cursor/opacity.
- Icon-only controls giữ accessible labels từ implementation hiện tại.
- Dialog/sheet focus behavior tiếp tục do Radix quản lý.
- Static/unit verification không thay thế kiểm tra bàn phím, zoom và visual clipping trên trình duyệt thật.

## 19. Static verifier

`pnpm verify:ui-visual-consistency` thực hiện:

1. Quét CSS/TS/TSX để chặn radius lớn/arbitrary, raw arbitrary color, arbitrary/hover elevation và hình tròn không allowlist.
2. Kiểm tra zero-radius tokens, MapLibre override và marker `rounded-none` trong shared primitives.
3. Chạy focused tests cho primitives, dialogs, badges, auth, dashboard, drones, logs, flight plans, route editor và restricted-zone form.

Verifier chỉ đọc source và chạy test; không sửa file, không khởi động service và không thay dữ liệu.

## 20. Regression tests

`ui-visual-system.spec.tsx` xác nhận:

- Button variants, sizes, click, pending và disabled behavior.
- Input/select/textarea dùng chung border, focus và invalid language.
- Card không có elevation mặc định.
- Radius tokens bằng 0 và hai semantic circular markers vẫn tồn tại.

Dialog test được cập nhật để không còn kỳ vọng radius ở desktop. Các feature tests hiện hữu nằm trong focused verifier để bảo vệ behavior trong lúc style được chuẩn hóa.

## 21. Manual QA checklist

Kiểm tra trên trình duyệt thật tại 1440x900, 1280x720, 1024x768, 768x1024, 390x844 và 360x800; lặp lại luồng trọng yếu ở zoom 200%:

- Public landing, login, register, global error và 404.
- Dashboard, drones, flight-plan list/new/detail/report, flight-log list/detail và account security.
- Admin dashboard, users, drone models, restricted zones, safety rules, audit và operations.
- Hover/focus/active/disabled/pending/invalid/read-only states.
- Keyboard navigation, dialog focus trap, mobile sheet và map controls.
- Không clipping, overlap, horizontal overflow ngoài data table/map được thiết kế và không có console error.

Nếu browser automation không khả dụng, mục này phải được báo là chưa kiểm chứng thay vì suy luận từ unit test.

## 22. Kết quả và giới hạn

Hệ thống radius được chuẩn hóa ở token gốc; shared primitives mới loại bỏ lặp lại tại các feature có mức ảnh hưởng cao; decorative elevation bị loại bỏ; MapLibre controls cùng ngôn ngữ hình học với sản phẩm. Hai hình tròn và các overlay elevation còn lại đều có lý do semantic và được verifier bảo vệ.

Thay đổi không tác động backend, API contract, business behavior, authorization, route structure hoặc dependency. Manual visual QA vẫn là bước bắt buộc để xác nhận pixel rendering và interaction thực tế trên các viewport mục tiêu.
