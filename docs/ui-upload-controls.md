# Hệ thống tải lên và nhập tệp

## Shared primitive

Mọi file picker frontend dùng `FileDropzone` tại `apps/web/src/components/ui/file-dropzone.tsx`.
Primitive này sở hữu:

- native file input có label;
- drag/drop và phản hồi drag-over;
- kiểm tra số lượng, dung lượng, phần mở rộng và MIME;
- copy định dạng/dung lượng;
- trạng thái chưa chọn, đã chọn, đang kiểm tra, đang tải lên và lỗi inline;
- hành động thay hoặc xóa lựa chọn.

Feature vẫn sở hữu parsing nội dung, schema validation, preview, API mutation và lifecycle backend.
Không đưa logic CSV, GeoJSON, object storage hoặc malware scan vào primitive.

## Pattern giao diện

Trạng thái chưa chọn:

```text
[Icon]

Kéo và thả tệp {loại} vào đây
hoặc
[Chọn tệp {loại}]

Chỉ hỗ trợ {phần mở rộng} • Tối đa {dung lượng}
```

Sau khi chọn, dropzone hiển thị tên, dung lượng, trạng thái và hành động thay/xóa. Không tiếp tục
hiển thị giao diện trống. Tên dài phải wrap trong vùng `min-w-0`; không hiển thị local path hoặc
raw byte.

## Luồng nghiệp vụ

- Flight Log CSV: chọn hoặc thả tệp, giữ trong form state, chỉ upload khi bấm `Tải tệp CSV lên`.
- Restricted Zone import dialog: đọc JSON cục bộ, gọi preview, chỉ commit khi bấm xác nhận.
- Restricted Zone geometry editor: đọc và validate cục bộ, nạp geometry vào draft, không tự lưu hoặc
  publish.
- Admin Drone Model bulk JSON hiện dùng textarea theo contract; không có file picker để migrate.

## Validation và lỗi

Primitive yêu cầu phần mở rộng hợp lệ và, khi trình duyệt cung cấp MIME, MIME cũng phải nằm trong
allowlist. MIME rỗng được chấp nhận nếu phần mở rộng đúng vì trình duyệt có thể không cung cấp MIME.
`accept` chỉ hỗ trợ picker và không thay thế validation. Feature tiếp tục validate nội dung và
backend phải kiểm tra lại file upload.

Lỗi loại tệp, dung lượng, số lượng, JSON/GeoJSON/CSV schema hiển thị tại dropzone bằng
`role="alert"`. Không dùng toast, raw parser error, enum nội bộ hoặc stack trace. Một replacement lỗi
không được xóa lựa chọn hợp lệ trước đó.

## Accessibility và responsive

- Native input không dùng `display: none`; input liên kết với label, helper/error bằng
  `aria-describedby` và `aria-invalid`.
- Enter/Space trên input mở picker; drag/drop không phải cách duy nhất.
- Dropzone không mang role button và không lồng button trong button.
- Picker/remove có touch target từ shared button primitive; focus-visible dùng token `ring`.
- Action full width trên mobile, auto width từ `sm`; helper và tên tệp wrap, không tạo scroll ngang.
- Motion dùng token hiện tại và tuân thủ `prefers-reduced-motion`.

## Pattern bị cấm

- Native `<input type="file">` hoặc drag handlers ngoài `FileDropzone`.
- Tự upload/submit sau khi chọn tệp nếu flow yêu cầu preview hoặc xác nhận.
- Chỉ kiểm tra extension hoặc chỉ kiểm tra MIME.
- Toast cho lỗi validation file, progress giả, raw MIME/parser/scanner payload hoặc local path.
- Component uploader chứa logic riêng cho CSV, GeoJSON, Admin hoặc object storage.
