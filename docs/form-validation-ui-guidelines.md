# SkyRoute Form Validation UI Guidelines

## 1. Mục tiêu

Mọi form SkyRoute phải giúp người dùng xác định được lỗi, hiểu cách sửa và tiếp tục thao tác mà không làm lộ mã lỗi hoặc thông tin kỹ thuật. Validation phía client cải thiện trải nghiệm; backend vẫn là nguồn kiểm tra bắt buộc.

Chuỗi hành vi chuẩn:

```text
submit không hợp lệ
-> đánh dấu đúng control
-> hiển thị lỗi cụ thể cạnh field
-> hiển thị summary khi form dài
-> focus hoặc cho phép chọn field lỗi
-> xóa lỗi khi giá trị đã hợp lệ
-> backend kiểm tra lại khi submit
```

## 2. Field-level errors

- Lỗi sửa được tại một field phải hiển thị ngay dưới field đó.
- Control dùng `aria-invalid="true"`, border/ring `destructive` và giữ focus ring rõ ràng.
- Error có ID ổn định và được nối bằng `aria-describedby`.
- Không chỉ dùng màu; nội dung lỗi luôn hiện bằng chữ.
- Helper vẫn hiển thị khi còn hữu ích. Không tạo vùng chiều cao cố định để chờ lỗi.
- Dùng `FormField` và `FieldErrorMessage` cho form mới. Form chuyên biệt có thể giữ wrapper riêng nếu cần nhiều lỗi trên một field nhưng phải giữ cùng semantics.

## 3. Section-level errors

Lỗi không thuộc một field duy nhất, như geometry chưa hoàn chỉnh hoặc route thiếu cấu trúc, hiển thị gần section liên quan. Section alert phải nêu hành động tiếp theo và không tô lỗi toàn bộ canvas hoặc card.

## 4. Form-level errors

`FormLevelError` dành cho network/API unavailable, permission, conflict, session hoặc lỗi hệ thống. Không chuyển lỗi field lên form-level khi backend đã cung cấp path/code có thể ánh xạ an toàn.

## 5. Error summary

`FormErrorSummary` dùng cho wizard, editor dài, field array, nhiều section hoặc fullscreen editor.

- Summary có heading, semantic list và `role="alert"` sau submit.
- Mỗi item dùng nhãn tiếng Việt, không dùng raw Zod path.
- Item có `targetId` là nút điều hướng tới control tương ứng.
- Utility loại bỏ lỗi trùng nhưng giữ thứ tự hiển thị.
- Form nhỏ từ hai đến ba field không cần summary nếu mọi lỗi cùng nằm trong viewport.

## 6. Focus và scroll

- React Hook Form giữ `shouldFocusError` cho control thông thường.
- Custom/local-state form dùng `focusFirstInvalidField` sau khi React đã render state lỗi.
- Summary item dùng ID thật của input/select/trigger/dropzone.
- Nếu field nằm trong step/panel đóng, mở vùng chứa trước rồi focus.
- Không dùng `setTimeout` để điều khiển focus.
- Map/geometry focus metadata hoặc summary, không focus canvas.

## 7. Backend error mapping

- Dùng `ApiClientError.options.code` và `fieldErrors[].path`; không parse `message`.
- Domain mapper chịu trách nhiệm copy tiếng Việt và danh sách path được phép.
- Unknown path, conflict, permission và network error dùng form-level fallback an toàn.
- Không hiển thị correlation ID, raw code, stack trace hoặc raw backend message.

| Backend code/path | Field/section UI | Nội dung tiếng Việt |
| --- | --- | --- |
| `EMAIL_ALREADY_EXISTS` | Register - Email | Đã có tài khoản sử dụng email này. |
| `INVALID_CURRENT_PASSWORD` | Change password - Mật khẩu hiện tại | Mật khẩu hiện tại không đúng. |
| `PASSWORD_REUSE_NOT_ALLOWED` | Change password - Mật khẩu mới | Mật khẩu mới phải khác mật khẩu hiện tại. |
| Auth `fieldErrors[].path` hợp lệ | Field tương ứng trong auth form | Copy tập trung theo field, không dùng message server. |
| `DRONE_MODEL_VERSION_ALREADY_EXISTS` | Drone Model - Phiên bản | Phiên bản mẫu drone này đã tồn tại. |
| `RESTRICTED_ZONE_VERSION_ALREADY_EXISTS` | Restricted Zone - Phiên bản | Mã và phiên bản khu vực này đã tồn tại. |
| `SAFETY_RULE_VERSION_ALREADY_EXISTS` | Safety Rule - Phiên bản | Phiên bản quy tắc an toàn này đã tồn tại. |
| Safety Rule `fieldErrors[].path` | Rule/field theo index | Copy từ catalog Safety Rule. |
| `FLIGHT_LOG_INVALID_TIMESTAMP_RANGE` | Flight Log - Kết thúc lúc | Thời điểm kết thúc phải sau thời điểm bắt đầu. |
| Battery range error | Flight Log - Pin lúc kết thúc | Pin lúc kết thúc không được lớn hơn pin lúc bắt đầu. |
| Upload file type/size/schema | CSV dropzone hoặc section upload | Copy an toàn theo loại lỗi upload. |

## 8. Toast policy

| Loại lỗi | Vị trí hiển thị | Có toast? |
| --- | --- | ---: |
| Field validation | Dưới field | Không |
| Section validation | Gần section | Không |
| Form conflict | Alert đầu form/gần action | Thường không |
| Network/API unavailable | Alert hoặc toast theo context | Có thể |
| Success | UI hoặc toast ngắn | Có thể |

Toast không thay thế validation inline, section alert hoặc error summary.

## 9. Conditional fields

- Khi dependency thay đổi, clear error và dữ liệu không còn áp dụng.
- Không giữ lỗi của control đã ẩn.
- Gắn issue vào field gần nguyên nhân nhất; chỉ dùng root khi không có field phù hợp.
- Safety Rule phân biệt evaluator, penalty rule và finding-code rule bằng validation theo nhánh hiện tại.

## 10. Field arrays

- Dùng ID ổn định làm React key; index chỉ dùng cho path/nhãn trình bày.
- Summary chuyển `rules.1.findingCodes` thành “Quy tắc 2 - Mã phát hiện”.
- Reorder/delete/add phải tạo lại path và error count theo dữ liệu hiện tại.
- Header item collapsed hiển thị số lỗi và summary mở/focus đúng item.
- Flight Plan waypoint chuyển path thành “Điểm N - field label”, không render path kỹ thuật.

## 11. Control-specific guidance

- **Input/Textarea/Select:** dùng `fieldControlStyles`; `aria-invalid` tự kích hoạt semantic border/ring.
- **Checkbox/Radio/Switch:** lỗi đặt cạnh group và liên kết control; không coi `false` là thiếu nếu false hợp lệ.
- **Date/time:** tắt native duplicate validation bằng `noValidate`; kiểm tra format, timezone và quan hệ bắt đầu/kết thúc.
- **Number:** phân biệt rỗng, `0`, `NaN`, âm và vượt giới hạn; không dùng truthiness.
- **FileDropzone:** lỗi type/size ở dropzone; giữ file hợp lệ cũ khi file thay thế sai nếu flow cho phép.
- **JSON editor:** parse/schema error đặt cạnh editor/preview, có item index dễ hiểu và không render stack.
- **Map/coordinates:** latitude/longitude có lỗi riêng; geometry-level error ở editor section.

## 12. Draft và publish validation

- Draft vẫn chặn dữ liệu sai kiểu, cấu trúc hỏng và persistence constraint.
- Preview/publish/confirm áp dụng business completeness và blocker do backend quy định.
- Không bắt draft đạt điều kiện publish nếu specification không yêu cầu.
- Không nới backend validation hoặc tự chuyển trạng thái để che lỗi UI.

## 13. Accessibility

- Label liên kết với control bằng `htmlFor`/`id`.
- Error có ID ổn định, `role="alert"` và được nối vào `aria-describedby`.
- Helper và error có thể cùng được mô tả.
- Summary có heading, list, focus target và `tabIndex={-1}`.
- Custom controls forward ref hoặc cung cấp ID/trigger có thể focus.
- Error copy wrap tự nhiên, không fixed height, không chỉ dùng màu hoặc tooltip.
- Keyboard order theo DOM; focus-visible không bị destructive ring che khuất.

## 14. Responsive

- Grid nhiều cột chuyển về một cột theo breakpoint hiện có.
- Summary, message dài và control không tạo horizontal overflow.
- Dialog/fullscreen editor chỉ có scroll container chủ động; sticky action không che field cuối.
- Kiểm tra tối thiểu desktop, tablet, `390x844`, `360x800` và 200% zoom.

## 15. Testing

Tối thiểu phải test:

- Shared field: normal, invalid, helper, helper + error, disabled + invalid, Input/Select/Textarea.
- Summary: empty, dedupe, semantic list, safe label, click/focus.
- Feature: client invalid không gọi API, server code/path vào đúng field, unknown/network ở form-level.
- Nested/conditional: đúng item, clear khi dependency đổi, panel mở trước focus.
- File/JSON/map: lỗi ở uploader/editor/coordinate field tương ứng.

Static verifier `pnpm --filter @skyroute/web audit:form-validation-ui` chỉ là lớp bảo vệ bổ sung cho raw red utilities, validation toast, timeout focus và marker ở các form dài. Verifier không thay thế component tests hoặc manual QA.

## 16. Route audit

| Route | Form | Pattern cũ | Pattern mới | Summary | Server mapping |
| --- | --- | --- | --- | ---: | ---: |
| `/login` | Login | Inline + form fallback | Inline semantic, safe form error | Không | Có |
| `/register` | Register | Helper bị thay bởi error; duplicate ở form | Helper + field error; duplicate email vào field | Không | Có |
| `/settings/security` | Profile | Inline | Inline semantic | Không | Có |
| `/settings/security` | Change password | Domain errors ở form | Current/new password domain errors vào field | Không | Có |
| `/flight-plans/new` | Wizard | Summary chuỗi, nested label hạn chế | Summary theo step/waypoint và focus target | Có | Có |
| `/flight-plans/:id` | Wizard/editor | Như create | Như create, giữ draft/publish boundary | Có | Có |
| `/drones` | Drone dialog | Inline wrapper riêng | Shared message + summary theo field | Có | Có |
| `/drones` | Battery dialog | Inline wrapper riêng | Shared message + summary theo field | Có | Có |
| `/flight-logs` | Manual log | Optional number/date lỗi trong mutation | Zod inline, relation errors, focus và summary | Có | Có |
| `/flight-logs` | CSV upload | File/plan lỗi chung | Dropzone + field errors, summary và focus | Có | Có |
| `/flight-logs/:id` | Relink/confirm dialogs | Action/domain alerts | Giữ section/form error đúng action | Không | Có |
| `/admin/users` | Lifecycle dialogs | Confirm/action validation | Giữ action-level vì không có editable field phức tạp | Không | Có |
| `/admin/drone-models` | Create/bulk JSON | Inline lặp, version conflict chung | Shared fields/summary; version conflict inline | Có | Có |
| `/admin/drone-models/:id` | Edit/create version | Invalid chỉ khóa action | Inline version error và safe domain mapping | Có | Có |
| `/admin/restricted-zones` | Create | Một số metadata thiếu inline error | Mọi metadata có inline error + summary | Có | Có |
| `/admin/restricted-zones/:id` | Edit/create version | Version conflict chung | Version conflict inline; geometry ở section | Có | Có |
| `/admin/safety-rules` | Draft/list actions | Domain alerts | Giữ đúng draft/publish boundary | Theo form | Có |
| `/admin/safety-rules/:id` | Dynamic rules | Summary chuyên biệt | Nested label/count/focus, safe preview label | Có | Có |
| `/admin/audit-logs` | Filters/detail | Không phải submission form | Không thêm validation presentation không cần thiết | Không | Không |

Route `/settings/account` không tồn tại trong App Router hiện tại; chỉnh sửa hồ sơ đang nằm trong `/settings/security`. Filter/search forms không được biến thành submission error forms nếu không có validation nghiệp vụ.

## Kết quả validation

Kết quả tự động và manual QA của đợt audit được ghi trong báo cáo thực thi cuối, dựa trên lệnh và trình duyệt đã chạy thực tế. Tài liệu này mô tả contract ổn định, không ghi kết quả dự kiến.
