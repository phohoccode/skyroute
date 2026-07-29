# Hệ thống badge trạng thái

## Mục đích

Frontend dùng một ngôn ngữ trình bày trạng thái thống nhất. Domain enum vẫn thuộc API/type hiện có; lớp presentation chỉ quyết định nhãn tiếng Việt, semantic variant và icon. Không suy ra nghiệp vụ từ màu hoặc text đã render.

## Semantic variants

| Variant | Ý nghĩa | Ví dụ |
| --- | --- | --- |
| `neutral` | Chưa bắt đầu, metadata không mang đánh giá | Bản nháp, thủ công, người dùng |
| `info` | Có dữ liệu hoặc thông tin tham khảo | Đã phân tích, quản trị viên, tải lên CSV |
| `success` | Kết quả tích cực đã hoàn tất | Hoàn thành, đang hoạt động, tệp an toàn |
| `warning` | Cần chú ý hoặc dữ liệu chưa đầy đủ/cũ | Cảnh báo, dữ liệu một phần, chưa hoàn chỉnh |
| `danger` | Thao tác hoặc xử lý thất bại | Phân tích thất bại, tài khoản bị khóa |
| `critical` | Blocker, cấm hoặc sự cố nghiêm trọng | Bị chặn, cấm bay, malware, provider down |
| `progress` | Công việc đang chờ hoặc đang chạy | Đang phân tích, đang quét, đang xử lý |
| `inactive` | Kết thúc bình thường hoặc không còn áp dụng | Đã lưu trữ, đã hủy, đã hết hạn |

Không dùng `success` chỉ vì bản ghi đang tồn tại. Không dùng `danger` cho archive/cancel bình thường. `ACTIVE` của operational alert là `warning`, vì nó diễn tả cảnh báo đang xảy ra chứ không phải kết quả tích cực.

## Kiến trúc

- `components/status/status-badge.tsx`: component trình bày duy nhất, hỗ trợ kích thước `sm` và `md`.
- `components/status/status-presentation.ts`: type, fallback và resolver chung.
- `components/status/access-status-presentations.ts`: role/access metadata dùng ngoài Admin.
- `components/status/severity-presentations.ts`: severity/finding dùng chung.
- `components/status/airspace-status-presentations.ts`: loại Restricted Zone dùng chung giữa Admin và bản đồ.
- `components/status/data-status-presentations.ts`: độ mới/khả dụng của dữ liệu.
- Mỗi feature giữ mapping type-safe cho enum thuộc domain của feature đó.

Mapping phải dùng `satisfies Record<DomainStatus, StatusPresentation>` khi domain có union type. Giá trị mới chưa được nhận diện dùng fallback `Chưa xác định` với variant `neutral`; không render raw enum.

## Lifecycle và severity

Lifecycle và severity là hai trục độc lập. Một Restricted Zone có thể đồng thời hiển thị `Đang hoạt động` và `Cấm bay`; Safety Rule có thể là `Đã phát hành` và `Nghiêm trọng`. Khi thời gian hiệu lực làm thay đổi ý nghĩa, badge `Chưa có hiệu lực` hoặc `Đã hết hiệu lực` được hiển thị riêng, không ghi đè lifecycle từ API.

Readiness `Sẵn sàng` chỉ mô tả kết quả theo dữ liệu và quy tắc hiện tại. Badge không phải bảo đảm tuyệt đối về an toàn hoặc tính pháp lý; phần nội dung report giữ context/disclaimer nghiệp vụ.

## Token và dark mode

Mỗi variant dùng ba CSS variable: `--status-<variant>-background`, `--status-<variant>-border` và `--status-<variant>-foreground`. Light và dark mode đều định nghĩa đủ ba token trong `globals.css`. Feature component không hardcode màu Tailwind cho badge.

Đối chiếu tương phản foreground/background bằng công thức WCAG cho 16 cặp token cho kết quả từ `6.81:1` đến `13.22:1`. Đây là phép đo riêng cho text của badge, không phải tuyên bố tuân thủ accessibility cho toàn bộ website.

## Accessibility và layout

- Mỗi badge luôn có nhãn text nhìn thấy; icon chỉ bổ trợ và có `aria-hidden="true"`.
- Badge tĩnh không dùng `role="status"`; live announcement thuộc parent có thay đổi động.
- Không dùng colored dot làm tín hiệu duy nhất.
- Nhãn dài được wrap; badge không truncate ý nghĩa và không có kích thước cố định gây tràn bảng/card.
- Badge không tương tác. Filter/action phải dùng select, button hoặc link đúng semantics.

## Animation

Badge chỉ transition `color`, `background-color`, `border-color`, `opacity` và `box-shadow` với motion token chung. Không dùng `transition-all`; không pulse critical/error. Trạng thái tiến trình dùng icon và text, không phụ thuộc animation.

## Quy tắc cấm

- Không tạo `StatusBadge` cục bộ hoặc bảng màu riêng trong feature.
- Không render trực tiếp enum tiếng Anh.
- Không dùng cùng một badge để gộp lifecycle, severity và effective state.
- Không đổi màu theo label string hoặc suy đoán ngoài contract.
- Không đặt status badge trong `button` nếu bản thân badge không phải action.

## Kiểm tra

Chạy `pnpm verify:ui-status-badges`. Verifier audit source, chạy shared/domain/representative tests, build production, khởi động Next production và smoke các route Dashboard, Flight Plans, Flight Logs và Admin. Static allowlist chỉ dành cho màu của nội dung không phải status và phải có lý do ngay trong script.
