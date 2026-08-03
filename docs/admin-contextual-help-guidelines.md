# Admin Contextual Help Guidelines

## 1. Mục tiêu

Contextual help giải thích workflow Admin có nhiều trạng thái hoặc hành động ảnh hưởng dữ liệu dùng
cho phân tích. Help không thay thế label, validation inline, checklist hành động hoặc confirmation
dialog tại đúng thời điểm.

## 2. Khi nào cần nút Hướng dẫn

Thêm nút `Hướng dẫn` khi trang có workflow nhiều bước, draft/preview/publish/versioning, editor
chuyên biệt, thuật ngữ khó suy luận, nhiều trạng thái phụ thuộc hoặc hành động có thể ảnh hưởng các
phân tích mới. Nội dung phải theo đúng feature và không được trình bày như một action bắt buộc.

Không thêm help modal cho list/filter đơn giản hoặc CRUD đã có label và confirmation rõ ràng.

## 3. Khi nào chỉ cần helper text

Helper text phù hợp với định dạng field, đơn vị, ý nghĩa một trạng thái hoặc hướng dẫn ngắn tại đúng
control. Validation kéo dài như publish blocker phải hiển thị inline gần action, không đặt riêng trong
tooltip hoặc toast.

## 4. Khi nào dùng confirmation dialog

Confirmation dialog dùng cho publish, archive, lock và mutation khó hoàn tác. Dialog phải tóm tắt
đối tượng và ảnh hưởng của action, chặn double submit và giữ thứ tự Hủy trước action xác nhận. Help
dialog không thay thế confirmation.

## 5. Shared help dialog

`apps/web/src/components/shared/admin-help-dialog.tsx` là shell dùng chung. Shell cung cấp trigger
có accessible name, Radix focus trap, Escape, focus return, header/footer cố định và một vùng body
cuộn. Nội dung nghiệp vụ nằm trong component feature riêng; không đưa tất cả nội dung Admin vào
shared primitive.

## 6. Nội dung theo feature

- Safety Rules: mục đích, hard blocker và scoring rule, draft/save/preview/publish/archive, điều kiện
  phát hành và ảnh hưởng tới phân tích mới.
- Restricted Zones: vòng đời phiên bản, MapLibre geometry editor, Polygon/MultiPolygon, GeoJSON,
  validation, save/publish/archive.
- Các feature khác tiếp tục dùng helper text và confirmation hiện có cho đến khi audit chứng minh
  workflow cần giải thích dài hơn.

## 7. Accessibility

- Trigger luôn có icon kèm text.
- Dialog luôn có title và description.
- Escape đóng dialog; focus quay về trigger.
- Nội dung dài dùng semantic heading/list và chỉ một vùng scroll.
- Trạng thái checklist có icon và text, không phụ thuộc màu.
- Action bị khóa liên kết với phần giải thích bằng `aria-describedby` khi phù hợp.
- CTA focus đúng control trong cùng lượt xử lý, không dùng timeout.

## 8. Responsive

Dialog giới hạn theo `100dvh`, body cuộn độc lập, không có chuỗi kỹ thuật gây tràn ngang và footer
không che nội dung. Trigger/action được phép wrap trên màn hình hẹp. Các breakpoint cần kiểm tra gồm
desktop, tablet, 390x844, 360x800 và 200% zoom.

## 9. Testing

Test feature phải kiểm tra trigger, title, nội dung chính, nút đóng, Escape và focus return. Workflow
Safety Rule còn phải kiểm tra từng publish requirement, CTA, dirty state, missing/outdated preview,
typed validation mapping và việc checklist/button dùng cùng eligibility result.

## 10. Danh sách route đã audit

| Route | Có hướng dẫn? | Vị trí | Nội dung chính | Lý do |
| --- | ---: | --- | --- | --- |
| `/admin` | Không | Inline status hiện có | Provider, queue và dependency status | Trang read-only; trạng thái và hành động refresh đã nằm đúng ngữ cảnh. |
| `/admin/users` | Không | Helper/filter hiện có | Tìm kiếm, role, trạng thái | List và filter trực tiếp, không có workflow nhiều bước. |
| `/admin/users/:id` | Không | Confirmation hiện có | Lock, unlock, archive, session impact | Action rủi ro đã có mô tả và confirmation theo từng hành động. |
| `/admin/drone-models` | Không | Helper/form hiện có | List, draft và bulk create | Label, validation và dialog hiện tại đủ cụ thể; không thêm help vào list. |
| `/admin/drone-models/:id` | Không | Helper/confirmation hiện có | Edit draft, publish, version, archive | Lifecycle action đã tách rõ và không có preview/hash dependency. |
| `/admin/restricted-zones` | Không | Helper/import dialog hiện có | Filter, create và GeoJSON import | List đơn giản; import có validation/preview ngay trong dialog. |
| `/admin/restricted-zones/:id` | Có | Nhóm action đầu trang | Geometry editor, GeoJSON, validation và lifecycle | Editor bản đồ, MultiPolygon và versioning cần hướng dẫn workflow dài. |
| `/admin/safety-rules` | Không | Helper/form hiện có | Filter và tạo draft | List không cần lặp nội dung workflow của detail editor. |
| `/admin/safety-rules/:id` | Có | Nhóm action đầu trang | Draft, validation, preview, publish, version và archive | Action chính phụ thuộc nhiều điều kiện và backend preview contract. |
| `/admin/audit` | Không | Helper/filter hiện có | Actor, action, result và thời gian | Read-only list; filter và cột đã diễn giải trực tiếp. |
| `/admin/audit/:id` | Không | Structured detail hiện có | Before/after, request và correlation | Detail read-only có section/label rõ; help modal sẽ lặp nội dung. |

