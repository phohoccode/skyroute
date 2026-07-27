# Chuẩn ngôn ngữ giao diện tiếng Việt

## Phạm vi

SkyRoute dùng tiếng Việt cho toàn bộ nội dung do hệ thống tạo và hiển thị trên website: tiêu đề, điều hướng, biểu mẫu, validation, trạng thái, thông báo lỗi, empty/loading state, dialog, tooltip, nội dung hỗ trợ và metadata.

Tên thương hiệu, tên nhà cung cấp, tên công nghệ, đơn vị, mã lỗi, enum/API value và định danh kỹ thuật không được dịch trong dữ liệu hoặc contract. Lớp trình bày phải ánh xạ các giá trị này sang nhãn tiếng Việt khi người dùng cần đọc ý nghĩa.

Phạm vi audit gồm toàn bộ route, component, feature, helper, provider, config, test và public asset
của `apps/web`, cùng các message từ `apps/api` thực sự được Admin UI hoặc frontend hiển thị.

## Glossary

`docs/ui-text-glossary-vi.md` là nguồn thuật ngữ chuẩn. Các thuật ngữ lặp lại như Kế hoạch bay,
Nhật ký chuyến bay, Điểm hành trình, Khu vực hạn chế, Quy tắc an toàn và Nhà cung cấp dữ liệu không
được dịch khác nhau giữa các feature. “Drone” được giữ theo cách dùng phổ biến của sản phẩm.

## Quy ước

- Dùng `docs/ui-text-glossary-vi.md` làm nguồn thuật ngữ thống nhất.
- Dùng `apps/web/src/content/vi` cho nội dung dùng chung và ánh xạ theo code ổn định.
- Không parse hoặc sửa API error code, enum, route, GeoJSON discriminator hay giá trị database để phục vụ bản dịch.
- Dùng `formatUiDateTime()` và `formatUiNumber()` để định dạng theo `vi-VN`.
- Nội dung do quản trị viên hoặc người dùng nhập, tên thực thể, tên nhà cung cấp và mã kỹ thuật được giữ nguyên.
- Không hiển thị raw backend message khi đã có code hệ thống ổn định; ánh xạ code sang nội dung tiếng Việt an toàn.

## Tổ chức nội dung

- `apps/web/src/content/vi/common.ts`: hành động chung và nhãn presentation cho enum/status.
- `apps/web/src/content/vi/domain-messages.ts`: finding, assumption, validation issue, dashboard
  action và error code theo domain.
- Text đặc thù chỉ dùng một lần có thể đặt gần component để giữ ngữ cảnh rõ ràng.
- Không cài i18n framework hoặc runtime language switch khi sản phẩm chỉ hỗ trợ tiếng Việt.

## Backend error mapping

Frontend ánh xạ lỗi bằng stable error code trong các module auth, drone, flight plan, flight log và
Admin. Raw database, provider, queue, stack trace hoặc message không ổn định không được render. Các
message Health/Provider bắt buộc hiển thị trong Admin UI được trả bằng tiếng Việt mà không thay đổi
error envelope, status code hoặc contract API.

## Ngày giờ và số

`apps/web/src/lib/date-time.ts` định nghĩa `UI_LOCALE = 'vi-VN'` và cung cấp
`formatUiDateTime()`, `formatUiNumber()` cùng `getUiTimeZone()`. Component không tự gọi formatter
locale khác. Timezone hiện tại và dữ liệu ISO truyền qua API không thay đổi.

## Allowlist tiếng Anh

`apps/web/scripts/ui-language-vi-allowlist.json` chỉ chứa exact text cùng lý do, và có thể giới hạn
bằng `scope` cụ thể. Không dùng wildcard hoặc miễn trừ toàn bộ file/thư mục. Ngoại lệ dành cho tên
thương hiệu, công nghệ, định dạng, đơn vị, enum/error code và khóa tương thích label cũ từ API.

## Thêm nội dung mới

1. Viết user-facing text bằng tiếng Việt và dùng thuật ngữ trong glossary.
2. Tái sử dụng content map nếu text là action, status hoặc error code dùng chung.
3. Giữ nguyên enum/API value; chỉ dịch nhãn presentation.
4. Dùng helper `vi-VN` cho ngày giờ và số.
5. Cập nhật glossary khi xuất hiện thuật ngữ mới.
6. Cập nhật test accessibility và chạy language verifier trước khi hoàn tất thay đổi.

## Kiểm tra

Chạy `pnpm verify:ui-language-vi`. Lệnh này:

1. Quét source frontend để tìm các cụm tiếng Anh giao diện đã cấm và khai báo `lang="en"`.
2. Tự tạo production build trong thư mục tạm riêng.
3. Quét output production theo cùng danh sách.
4. Smoke-check các cụm tiếng Việt đại diện cho landing, auth, workspace, bản đồ và admin.
5. Xóa build tạm và khôi phục `next-env.d.ts`.

Các ngoại lệ phải được ghi từng mục cùng lý do trong `apps/web/scripts/ui-language-vi-allowlist.json`. Không cho phép ngoại lệ theo toàn bộ file hoặc thư mục.

## Hạn chế còn lại

- Dữ liệu do người dùng hoặc Admin nhập, tên model, provider, filename và mã kỹ thuật có thể vẫn là
  tiếng Anh theo nguồn dữ liệu.
- Ảnh raster landing không có source text chỉnh sửa được; audit không phát hiện chữ tiếng Anh cần
  thay thế trong asset này.
- Verifier tập trung vào inventory và các cụm UI tiếng Anh đã biết để tránh false positive từ
  identifier hoặc thư viện đã minify; review code vẫn bắt buộc cho text mới.
