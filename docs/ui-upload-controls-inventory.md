# Inventory điều khiển tải lên và nhập tệp

> Audit ngày 29/07/2026. Inventory tính cả file picker và các action trực tiếp thuộc cùng workflow; toàn frontend chỉ có hai native file input.

| Feature | Route | Component | Loại file | UI hiện tại | Trạng thái | Vấn đề | Pattern đề xuất |
| ------- | ----- | --------- | --------- | ----------- | ---------- | ------ | --------------- |
| Flight Log | `/flight-logs` | Toolbar `FlightLogListPage` | CSV | Nút `Tải CSV lên` mở form inline | Mở form | Label chưa phân biệt rõ mở form với gửi tệp; toolbar mobile chưa stack rõ | Nút chính `Nhập từ tệp CSV`, icon `FileUp`, full width trên mobile |
| Flight Log | `/flight-logs` | `CsvUploadForm` file picker | CSV | Native input hiển thị theo trình duyệt | Chưa chọn / đã chọn | Giao diện phụ thuộc trình duyệt; thiếu help/error association và summary tệp | Shared `FileUploadButton` với native input accessible |
| Flight Log | `/flight-logs` | `CsvUploadForm` selected file | CSV | Chỉ tên file trong native input | Đã chọn | Không có size, MIME, trạng thái validation, thay/xóa rõ ràng | Shared `SelectedFileSummary` với thay/xóa lựa chọn |
| Flight Log | `/flight-logs` | `CsvUploadForm` submit | CSV | Nút `Tải CSV lên` | Pending / error / success chuyển route | Label trùng bước chọn/mở form; pending chưa dùng wording thống nhất | Nút `Tải tệp CSV lên`, spinner và pending cụ thể |
| Flight Log | `/flight-logs` | CSV template link | CSV | Text link `Tải mẫu CSV` | Luôn sẵn sàng | Thiếu icon và touch target đồng bộ | Action phụ `Tải tệp mẫu CSV`, icon `Download` |
| Restricted Zone | `/admin/restricted-zones` | Toolbar import trigger | GeoJSON/JSON | Nút outline mở dialog | Mở dialog | Toolbar chưa stack rõ trên mobile | Nút phụ `Nhập GeoJSON`, icon `FileUp`, cùng chiều cao nút tạo |
| Restricted Zone | `/admin/restricted-zones` | `RestrictedZoneImportDialog` picker, preview và commit | GeoJSON/JSON | Native input trong dialog; chọn tệp tự chạy preview; commit riêng | Chưa chọn / preview / lỗi / commit | Picker phụ thuộc trình duyệt; thiếu selected summary, replace/remove và association lỗi | Shared picker + summary; giữ nguyên preview trước commit và mutation hiện tại |

## Tổng hợp baseline

- 2 workflow có file: Flight Log CSV và Restricted Zone GeoJSON.
- 2 native `<input type="file">`; không có custom dropzone hoặc thư viện upload.
- 7 control liên quan trực tiếp: 2 toolbar trigger, 2 file picker, 2 submit/commit action và 1 template download.
- Flight Log security scan diễn ra sau upload ở trang chi tiết; không có re-upload API hoặc retry-scan API trong frontend hiện tại.
- Không thêm dropzone vì cả hai workflow đều là form/dialog có bước xác nhận rõ và file đơn nhỏ.

## Trạng thái sau chuẩn hóa

| Workflow | Kết quả |
| -------- | ------- |
| Flight Log CSV | Toolbar, picker, selected summary, template, submit và re-upload sau lỗi scan đã dùng pattern thống nhất. Dung lượng tối đa lấy từ CSV schema API; chọn tệp không tự upload. |
| Restricted Zone GeoJSON | Toolbar giữ thứ tự import trước/create sau; dialog dùng shared picker và summary; preview vẫn chạy trước và commit chỉ chạy khi người dùng xác nhận. |
| Native file input | Giảm từ 2 implementation feature xuống đúng 1 implementation trong `FileUploadButton`. |
| Dropzone | Không có; không tạo mới vì chưa có workflow cần vùng thả lớn. |
| Ngoại lệ | Không có file picker feature nào nằm ngoài shared foundation. API retry scan chưa tồn tại nên trạng thái scan failed dùng action tải tệp khác theo lifecycle hiện hành. |
