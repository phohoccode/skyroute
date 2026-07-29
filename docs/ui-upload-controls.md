# Hệ thống điều khiển tải lên và nhập tệp

## Chọn pattern

- Dùng `FileUploadButton` khi người dùng chọn một tệp từ máy. Native file input phải nằm trong shared component; validation và API call vẫn thuộc feature.
- Dùng action `upload` cho tệp được gửi lên server, `import` cho dữ liệu được nhập vào hệ thống và `replace` khi thay lựa chọn hiện tại.
- Chỉ dùng dropzone cho luồng upload chính cần vùng thả lớn. Import nhanh trong toolbar và re-upload trong trạng thái lỗi dùng button. Hiện dự án không cần dropzone.
- Chọn tệp không được tự submit nếu luồng có preview hoặc bước xác nhận.

## Nội dung và visual

- Label mở picker: `Chọn tệp CSV`, `Chọn tệp GeoJSON`, `Thay tệp`.
- Label gửi server: `Tải tệp CSV lên`. Label commit dữ liệu: `Nhập dữ liệu`.
- Upload từ máy dùng icon `Upload`; import dùng `FileUp`; thay tệp dùng `RefreshCw`; tải template dùng `Download`.
- Hành động chính dùng variant primary. Import bổ sung và chọn tệp dùng secondary. Thay/xóa trong summary dùng ghost. Không dùng destructive cho upload.
- Trigger có touch target tối thiểu 44 px, icon 16 px, label luôn hiển thị và full width trên mobile khi là hành động chính.

## Trạng thái

- Trước khi chọn, mô tả loại file và dung lượng tối đa bên dưới trigger. Dung lượng phải lấy từ contract/config khi backend cung cấp.
- Sau khi chọn, dùng `SelectedFileSummary` để hiển thị tên an toàn, MIME, kích thước, validation sơ bộ và action thay/xóa.
- Pending khóa hành động không an toàn, giữ nguyên kích thước control và dùng spinner kèm mô tả bước cụ thể. Không hiển thị phần trăm giả.
- Lỗi đặt sát control, dùng `role="alert"`, `aria-invalid` và `aria-describedby`. Không xóa lựa chọn hợp lệ khi một lần thay tệp mới thất bại.
- Success chỉ được công bố khi đúng lifecycle. Flight Log ở trạng thái cách ly hoặc đang quét chưa phải xử lý thành công.
- `INFECTED` và `SCAN_FAILED` cho phép tải tệp khác; không cung cấp xem trước hoặc tải xuống tệp nhiễm. Chỉ hiện retry scan khi backend có API tương ứng.

## Accessibility và responsive

- Native input liên kết bằng `label`/`htmlFor`, vẫn nằm trong accessibility tree và hỗ trợ keyboard mặc định. Không dùng `display: none` hoặc click qua ref.
- Trigger có focus ring; icon là decorative; help/error có ID ổn định; summary và trạng thái được announce bằng text, không chỉ bằng màu.
- Tên file dài được wrap trong container `min-w-0`; không hiển thị local path.
- Toolbar stack trên mobile và wrap trên tablet; action cùng hàng có cùng chiều cao. Summary action full width trên mobile và trở về auto width từ breakpoint `sm`.
- Motion chỉ dùng token `motion-action`/`motion-state-enter` và phải tôn trọng reduced motion từ UI system.

## Ví dụ

```tsx
<FileUploadButton
  accept=".csv,text/csv"
  description="Chấp nhận tệp CSV, tối đa 10 MB."
  label="Chọn tệp CSV"
  onFileSelect={handleFile}
/>
```

Business validation, preview, malware scan và mutation không được đưa vào shared component.

## Pattern bị cấm

- Native `<input type="file">` ngoài shared picker hoặc mỗi feature tự tạo file picker/dropzone.
- Label tiếng Anh, icon-only upload trigger, local path hoặc raw API/scanner payload.
- Upload tự động khi flow yêu cầu preview/confirm; đóng dialog trước success; xóa file hợp lệ khi retry thất bại.
- `transition-all`, animation kéo dài, progress giả hoặc dùng top loader thay trạng thái pending tại control.
