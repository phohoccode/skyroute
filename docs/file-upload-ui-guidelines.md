# SkyRoute File Upload UI Guidelines

## 1. Mục tiêu

Chuẩn hóa file picking, drag/drop, validation cơ bản và feedback mà không trộn nghiệp vụ CSV,
GeoJSON, object storage hoặc malware scanning vào UI primitive.

## 2. Khi nào dùng dropzone

Dùng `FileDropzone` khi người dùng chọn một hay nhiều tệp, cần thấy định dạng/dung lượng, có thể kéo
thả và cần giữ selection để preview hoặc submit. Mọi workflow file hiện tại đều dùng primitive này.

## 3. Khi nào chỉ dùng file picker

Không tạo file picker cho dữ liệu hiện chỉ nhập bằng textarea, ví dụ bulk Drone Model JSON. Chỉ thêm
file picker khi contract sản phẩm hỗ trợ chọn tệp thực tế; khi đó vẫn dùng `FileDropzone`, không tạo
native input riêng.

## 4. Shared component API

```tsx
<FileDropzone
  accept={{ 'text/csv': ['.csv'] }}
  acceptedFileLabel="CSV"
  files={selectedFile === null ? [] : [selectedFile]}
  maxFiles={1}
  maxSizeBytes={1_048_576}
  onFilesSelected={handleFilesSelected}
  onRemoveFile={handleRemoveFile}
  error={fileError}
/>
```

`accept` mô tả MIME và extension. `files` là controlled state. `status` là một trạng thái phân biệt
`validating`, `uploading` hoặc `completed`; feature không truyền nhiều boolean có thể mâu thuẫn.

## 5. Trạng thái giao diện

- Empty: icon, hướng dẫn kéo thả, `hoặc`, picker và helper.
- Drag active: border primary, nền accent, copy `Thả tệp tại đây`.
- Drag invalid: border destructive nhẹ; chưa phát error cho tới khi drop.
- Selected: tên, dung lượng, trạng thái, thay và xóa lựa chọn.
- Validating/uploading: live status, khóa thao tác không an toàn; chỉ hiện progress khi có số liệu thật.
- Completed: chỉ dùng khi lifecycle thật đã hoàn tất, không dùng cho quarantine/scan pending.
- Disabled: vẫn đọc được copy và selection, không mở picker hoặc nhận drop.

## 6. Validation

Primitive kiểm số lượng, file rỗng, dung lượng, extension và MIME. MIME rỗng được phép khi extension
đúng; MIME có giá trị nhưng không khớp bị từ chối. Feature kiểm encoding, JSON/CSV/GeoJSON syntax và
schema. Backend upload kiểm lại MIME/content/size/schema và ownership.

## 7. Error handling

Lỗi nằm trong dropzone, có icon và `role="alert"`: sai loại, quá dung lượng, quá nhiều tệp, parse lỗi
hoặc schema lỗi. Không hiển thị error code, stack trace hay raw parser/scanner payload. Replacement
lỗi không xóa selection hợp lệ; GeoJSON lỗi không thay geometry cũ.

## 8. Success và toast

Feedback nằm tại selected state hoặc preview. Không dùng toast cho validation. Chỉ dùng toast khi
dialog đã đóng và không còn vùng nào thể hiện kết quả; hiện các workflow này không cần toast trùng.

## 9. Accessibility

Native input luôn tồn tại, có label, helper/error qua `aria-describedby`, `aria-invalid` và hỗ trợ
Enter/Space. Drag/drop không phải cách duy nhất. Dropzone không là button nên không tạo nested
interactive element. Processing dùng live region; progress có accessible label; remove chứa tên
tệp; focus-visible và touch target dùng shared button primitive.

## 10. Responsive

Dropzone full width, không có width desktop cố định. Picker full width trên mobile; selected action
wrap từ `sm`. Helper và tên dài wrap, không gây scroll ngang. Dialog giữ một scroll container.
Desktop, tablet, mobile và 200% zoom phải được kiểm tra trên browser trước release.

## 11. Security

Client validation không chứng minh tệp an toàn. Không dùng tên file làm storage key, không lộ object
path, không render nội dung HTML/SVG, không log file content. CSV backend giữ quarantine, checksum,
content sniffing, malware scan và chỉ chuyển trusted khi clean.

## 12. Feature-specific wrappers

| Feature | Loại tệp | Max size | Max files | Xử lý | Shared component |
| --- | --- | ---: | ---: | --- | --- |
| Flight Log | CSV | Schema API/env, hiện 1 MB | 1 | Submit multipart → quarantine/scan/process | `FileDropzone` |
| Restricted Zone import | GeoJSON/JSON | 2 MB | 1 | Local parse → backend preview → commit | `FileDropzone` |
| Geometry editor | GeoJSON/JSON | 2 MB | 1 | Local parse/validation → geometry draft | `FileDropzone` |
| Drone Model bulk | JSON textarea | Không áp dụng | Không áp dụng | Preview/create từ text | Không dùng file picker |

## 13. Tests

Shared tests bao phủ copy, picker, keyboard, drag enter/leave/drop, extension/MIME, file rỗng,
boundary dung lượng, số lượng, disabled, error announcement, selected/replace/remove, progress và
tên dài. Feature tests bảo vệ no-auto-submit, CSV multipart, GeoJSON preview/commit, invalid
replacement và geometry draft.

Static verifier bắt buộc đúng một native input trong shared primitive, không custom drag handler ở
feature và đủ ba consumer hiện tại.

Kết quả validation ngày 02/08/2026:

- focused upload/GeoJSON suite: 4 file, 37 test pass;
- full web suite: 70 file, 408 test pass;
- upload verifier: static audit pass, 4 production route smoke pass;
- formatter, format check, lint và typecheck: pass;
- production build: API và web pass, 18 route Next.js được tạo.

Chrome DevTools đã mở `/flight-logs?upload=1`, nhưng phiên trình duyệt không có session nên ứng dụng
chuyển đúng về `/login?returnTo=/flight-logs`. Vì không dùng credential thật hoặc tạo dữ liệu test
tồn đọng, manual QA click/drag/drop trên route USER/ADMIN, mobile và 200% zoom chưa được xác nhận;
không được coi các mục này là pass chỉ từ component test.

## 14. Ngoại lệ

Chưa có upload ảnh, attachment hoặc nhiều tệp trong MVP. Khi thêm contract mới, copy thay theo loại
tệp (`Chọn ảnh`, `Chọn tệp JSON`), giới hạn thật và allowlist MIME/extension; không hardcode CSV.
