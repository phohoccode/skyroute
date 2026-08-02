# SkyRoute Button Color Audit

## 1. Mục tiêu

Chuẩn hóa màu button theo ý nghĩa hành động, mức ưu tiên và mức rủi ro mà không thay đổi nghiệp vụ, API hoặc submit flow. Audit bao phủ 104 file TSX, gồm public/auth, USER workspace, ADMIN, map editor và shared primitives. Inventory ban đầu ghi nhận 148 native `button`, 8 consumer dùng `Button`, 44 lời gọi `buttonStyles` và 63 link/action điều hướng.

## 2. Nguyên tắc semantic

- Xanh dương biểu thị hành động chính, không biểu thị trạng thái thành công.
- Trung tính biểu thị xem, sửa, quay lại, hủy, tải lại và các action phụ.
- Đỏ chỉ dành cho xóa, mất thay đổi chưa lưu hoặc hậu quả không thể khôi phục.
- Caution dành cho lưu trữ, khóa tạm thời hoặc thay đổi làm giảm khả năng sử dụng nhưng dữ liệu vẫn được giữ.
- Xanh lá chỉ dùng cho trạng thái hoàn tất/đang hoạt động/sẵn sàng, không dùng làm màu action mặc định.
- Selection và map mode dùng accent, đồng thời có `aria-pressed` hoặc `aria-current`; màu không phải tín hiệu duy nhất.
- Mỗi page/section chỉ có một primary nổi bật tại cùng thời điểm, trừ các action thuộc các trạng thái lifecycle loại trừ nhau.

## 3. Button variants chuẩn

| Variant | Mục đích | Token chính |
| --- | --- | --- |
| `primary` | Tạo, lưu, tiếp tục, phát hành, bắt đầu phân tích | `primary`, `primary-foreground` |
| `secondary` | Action phụ cần nền rõ hơn outline | `secondary`, `secondary-foreground` |
| `outline` | Xem, sửa, quay lại, làm mới, lọc | `background`, `border` |
| `ghost` | Toolbar nhẹ, menu, đóng/thu gọn | `transparent`, `muted` hover |
| `link` | Điều hướng nhẹ trong nội dung | `primary` foreground |
| `caution` | Lưu trữ, khóa, đánh dấu dữ liệu không hợp lệ | `caution`, `caution-border`, `caution-foreground` |
| `destructive` | Xóa hoặc bỏ thay đổi không thể khôi phục | `destructive`, `destructive-foreground` |

Tất cả variant dùng chung kích thước, `rounded-none`, transition, active feedback, focus ring, disabled opacity 60% và pending state từ `Button`/`buttonStyles`.

## 4. Primary actions

Các CTA chính được giữ hoặc chuyển về shared `primary`: đăng ký/mở dashboard trên landing, submit login/register, tạo/lưu flight plan, bắt đầu hoặc chạy lại phân tích khi là CTA của modal, thêm drone/pin, upload chính, tạo draft, phát hành, lưu form và đánh dấu flight plan sẵn sàng. Các lifecycle action `publish` và `create version` chỉ xuất hiện loại trừ nhau theo trạng thái nên không tạo hai primary cùng lúc.

## 5. Secondary actions

Các action xem, sửa, in, tải template, quay lại, refresh, retry, filter, pagination, import phụ và mở detail dùng `outline`, `ghost` hoặc `link`. Retry không dùng màu đỏ chỉ vì request trước thất bại. Dashboard alert CTA và report actions đã dùng `buttonStyles` thay cho class màu cục bộ.

## 6. Destructive actions

Destructive còn được dùng cho:

- Bỏ thay đổi chưa lưu trong flight-plan wizard và restricted-zone form/detail.
- Xóa rule khỏi draft safety-rule form.
- Xóa polygon trực tiếp trong geometry editor.

Archive không còn dùng destructive. Dialog không tô đỏ toàn bộ; chỉ confirmation action mang semantic tương ứng, còn Cancel là outline.

## 7. Warning/caution actions

`caution` là action semantic riêng, không dùng token `warning` của trạng thái. Consumer hiện tại:

- Lưu trữ drone, pin và flight plan.
- Lưu trữ user, drone model, restricted zone và safety rule.
- Khóa user do thao tác thu hồi phiên nhưng vẫn có thể mở khóa.
- Đánh dấu flight log không hợp lệ vì dữ liệu vẫn được giữ cho audit.

Unlock/restore vẫn là primary hoặc neutral tùy hierarchy, không chuyển thành xanh lá.

## 8. Map controls

Route editor và geometry editor giữ zoom, fit, pan, undo/redo ở neutral. Map mode được chọn dùng `bg-accent`, `border-primary`, text accent và `aria-pressed`. Polygon/row đang chọn dùng accent thay vì trông giống submit. Delete control vẫn có text/icon rõ; map marker, route overlay và status layer không thuộc hệ màu button và không bị thay đổi.

## 9. USER workspace

| Route/component | Nút | Variant cũ | Variant mới | Lý do |
| --- | --- | --- | --- | --- |
| `/dashboard` error | Thử lại | Primary hardcode | `primary` shared | CTA phục hồi chính |
| `/dashboard` header | Làm mới | Outline hardcode | `outline` shared | Action phụ |
| `/dashboard` empty | Tạo kế hoạch/thêm drone | Primary hardcode | `primary` shared | CTA chính của empty state |
| `/flight-plans` | Lưu trữ | Destructive confirmation | `caution` | Dữ liệu lịch sử được giữ |
| `/flight-plans/new`, `/flight-plans/:id` | Tiếp tục/lưu/phân tích | Primary | Giữ nguyên | Main flow action |
| Route editor map toolbar | Mode đang chọn | Outline không có state hoặc primary-like | Accent + `aria-pressed` | Phân biệt mode với submit |
| Flight plan report | Sửa/In/Đánh dấu sẵn sàng | Class cục bộ | Outline/outline/primary shared | Đúng hierarchy |
| `/drones` | Lưu trữ drone/pin | Text destructive | `caution` | Có thể lưu giữ dữ liệu, không xóa cứng |
| `/flight-logs` | Tải template | Link class cục bộ | `link` shared | Điều hướng/tải phụ |
| Flight log detail | Đánh dấu không hợp lệ | Destructive | `caution` | Dữ liệu vẫn được lưu để audit |
| Error/404/403 | Action đầu, quay lại | Màu ghép cục bộ | Primary + outline shared | Hierarchy nhất quán |
| `/settings/security` | Đổi mật khẩu | Primary | Giữ nguyên | Submit chính |

Login, register, wizard, analysis modal, battery/terrain/weather results, report, settings và table actions đã được rà soát. Không phát hiện action dùng xanh lá theo status hoặc retry dùng đỏ.

## 10. ADMIN

| Route/component | Nút | Variant cũ | Variant mới | Lý do |
| --- | --- | --- | --- | --- |
| `/admin/users` | Khóa | Outline/destructive confirm | `caution` | Ảnh hưởng truy cập nhưng có thể mở khóa |
| `/admin/users` | Lưu trữ | Destructive | `caution` | Không xóa user/report history |
| `/admin/users` | Mở khóa | Primary/outline | Giữ nguyên | Recovery action theo context |
| `/admin/drone-models/:id` | Lưu trữ | Destructive | `caution` | Version/history được giữ |
| `/admin/restricted-zones/:id` | Lưu trữ | Destructive | `caution` | Version cũ vẫn tham chiếu được |
| `/admin/safety-rules/:id` | Lưu trữ | Destructive | `caution` | Analysis/report cũ giữ rule version |
| Geometry editor | Mode active | Primary-like | Accent + `aria-pressed` | Mode không phải submit |
| Restricted-zone editor | Polygon active | Primary-like | Accent + `aria-pressed` | Selection không phải CTA |
| Audit/provider status | Xem, lọc, làm mới | Outline/link | Giữ nguyên | Action phụ, không dùng status color |

Các list/create page giữ một primary cho tạo draft; import, xem, filter và pagination là neutral. Operations route riêng không tồn tại trong App Router hiện tại; provider/queue state hiện có trong Admin đã được audit qua shared admin actions và không bị mở rộng nghiệp vụ.

## 11. Accessibility và contrast

- Contrast text/background: primary light/dark 5.17:1, destructive light/dark 4.83:1, caution light 8.75:1, caution dark 12.03:1, secondary light 14.33:1 và dark 14.03:1.
- Dark primary/destructive được làm đậm để đạt tối thiểu 4.5:1 với text trắng.
- Focus dùng ring 2px qua token `ring`; active có transform nhỏ và reduced-motion fallback.
- Disabled giữ opacity 60%, cursor không tương tác; pending giữ nguyên variant, spinner và `aria-busy`.
- Icon-only dùng size 44px và accessible name. Selected controls có ARIA state ngoài màu.

## 12. Shared primitive changes

- `ButtonVariant` bổ sung `caution` và `link`; không thêm dependency.
- Global CSS bổ sung bốn token action caution cho light/dark và expose qua Tailwind theme.
- `ConfirmationDialog` nhận `caution` và map trực tiếp sang shared variant; bootstrap focus/pending behavior không đổi.
- `FileUploadButton` dùng `buttonStyles` cho primary/outline/ghost thay vì lặp class màu.
- Admin helper bổ sung `cautionButtonClass` để list/detail dùng cùng primitive.

## 13. Local fixes

| Mức | Khu vực | Vấn đề | Sửa |
| --- | --- | --- | --- |
| P0 | Dark action tokens | Primary/destructive dưới 4.5:1 | Dùng sắc độ đậm đạt WCAG AA |
| P1 | USER/ADMIN archive | Recoverable action bị tô đỏ | Chuyển trigger và confirm sang caution |
| P1 | Admin lock/flight-log invalid | Impactful nhưng recoverable/retained | Chuyển sang caution |
| P1 | Map active modes | Selection giống primary submit hoặc không có visual state | Dùng accent + ARIA state |
| P2 | Auth/dashboard/report/error/upload | Lặp class semantic cục bộ | Dùng `Button`/`buttonStyles` |
| Giữ nguyên | Unsaved changes/delete | Có mất dữ liệu thật | Giữ destructive |
| Giữ nguyên | Publish/save/create/analyze | CTA chính | Giữ primary |
| Giữ nguyên | Status badges/map overlays | Không phải action | Không thay đổi |

## 14. Các ngoại lệ

- Landing hero dùng foreground trắng/đen theo ảnh nền (`inverse`) để giữ tương phản theo ngữ cảnh; vẫn kế thừa shared button base, focus, size và motion.
- Skip link dùng style visibility/accessibility riêng vì chỉ xuất hiện khi focus.
- Tab, disclosure, selectable row và navigation item là primitives theo role riêng; active state dùng accent/ARIA thay vì Button CTA.
- MapLibre control và map markers do control/overlay semantics riêng; chỉ kích thước/focus liên quan được giữ, không áp màu CTA.
- Link nội dung login/register/detail có underline và focus ring, không bị ép thành button có nền.

## 15. Tests và manual QA

Automated coverage:

- `button-color-semantics.spec.tsx`: toàn bộ variants, click, disabled, pending, focus, icon-only, archive caution và map active state.
- Existing auth, dashboard, wizard, route editor, report, drone/battery, flight-log, admin user/model/zone/rule và dialog tests bảo vệ behavior.
- `audit-ui-button-colors.mjs`: chặn raw hue trên action, primary/destructive hardcode, archive destructive, thiếu token/variant và map active state thiếu ARIA/accent.

Kết quả validation tự động:

- `pnpm format:check`: pass, toàn bộ file được kiểm tra tuân thủ Prettier.
- `pnpm lint`: pass, không có warning ESLint.
- `pnpm typecheck`: pass cho API và web.
- `pnpm --filter @skyroute/web test`: pass 70 file, 400 test.
- `pnpm --filter @skyroute/web verify:ui-visual-consistency`: pass 12 file, 110 test.
- `pnpm --filter @skyroute/web verify:ui-button-colors`: pass; đã kiểm tra 167 source file, 211 action, 8 `Button` consumer và 45 lời gọi `buttonStyles`.
- `pnpm build`: pass cho NestJS API và Next.js web; web tạo thành công 18 route production.

Manual QA trên desktop, mobile, dark mode và 200% zoom chưa thể thực hiện trong phiên này vì không có phiên trình duyệt khả dụng để kết nối. Các viewport này chưa được tuyên bố là pass; cần kiểm tra trực tiếp trước khi đóng hạng mục QA thủ công.
